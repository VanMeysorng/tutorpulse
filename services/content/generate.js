const { z } = require('zod');
const Question = z.object({
  type: z.enum(['mcq', 'num']),
  q: z.string().trim().min(3).max(500),
  options: z.array(z.string().trim().min(1).max(200)).length(4).optional(),
  answer: z.string().trim().min(1).max(200),
  concept: z.string().trim().min(1).max(80),
  clues: z.array(z.string().trim().min(1).max(400)).length(3),
}).superRefine((q, ctx) => {
  if (q.type === 'mcq' && (!q.options || !q.options.includes(q.answer))) ctx.addIssue({ code: 'custom', message: 'mcq answer must equal one of the options', path: ['answer'] });
  if (q.type === 'num' && !Number.isFinite(Number(q.answer))) ctx.addIssue({ code: 'custom', message: 'numeric answer must be a number', path: ['answer'] });
});
const PROMPT = `You write practice problems for a STEM teacher. Read the lesson notes and create problems that make students APPLY the methods, not recall the wording of the notes.

Return ONLY valid JSON in this shape:
{"cheat":[3-8 short lines: key formulas or rules],"questions":[12-15 question objects]}

Question object:
{"type":"num"|"mcq","q":string,"options":[4 strings],"answer":string,"concept":string,"clues":[3 strings]}

Rules for the questions:
1. At least 80% must be calculation or problem-solving tasks using NEW numbers and NEW functions that do not appear in the notes (for example: differentiate a given function, evaluate a gradient at a point, find a tangent, solve for a stationary point, compute a value).
2. Never ask "which term completes the sentence", never copy a sentence from the notes, and never ask for a definition word-for-word.
3. Use type "num" ONLY when the final answer is a single plain number (an integer or a decimal such as 7, -4, 0.5). The "answer" field must contain just that number, with no units, letters or symbols. Do not include "options" for num questions.
4. Use type "mcq" when the answer is an expression, equation or coordinate (for example 12x^2 + 2, y = 6x - 9, (3, -4)). Give exactly 4 options written in the same style; the "answer" must be copied character-for-character from one of the options. Wrong options must be realistic mistakes (wrong power, sign error, forgot a constant, substituted into y instead of dy/dx).
5. Write maths in plain text: x^2 for powers, sqrt() for roots, * for multiplication when needed.
6. Order from easy to hard: first single-rule problems, then multi-step problems, then 2-3 application problems that combine rules.
7. "concept" is a short topic label (2-4 words), e.g. "Power rule", "Gradient at a point", "Tangent equation", "Stationary points". Reuse the same labels so results can be grouped.
8. "clues" are three hints of increasing help: (1) which rule or formula applies, (2) the strategy or the step that is usually missed, (3) the first line of working. The third clue must stop BEFORE the last calculation: show the set-up (for example "f'(x) = 5x^4, now substitute x = 2") but never write the result. No clue may contain the final answer.
9. Check every answer by working it out before writing it.

NOTES:
`;

// Used when no AI key is configured: builds simple fill-in-the-blank questions from the notes.
// Clues guide the student but never reveal the answer.
const STOP = /^(the|this|that|with|from|where|which|about|there|their|these|those|when|then|than|into|over|under|between|because)$/i;
function generateFallback(notes) {
  const lines = notes.split(/\n|(?<=[.;])\s+/).map(s => s.trim()).filter(s => s.length > 5);
  const cheat = lines.slice(0, 8).map(l => l.slice(0, 200));
  const candidates = lines.filter(s => s.length >= 8 && s.length <= 250);
  const vocab = [...new Set(notes.split(/\s+/).map(w => w.replace(/[^\w-]/g, '')).filter(w => w.length > 4 && /^[A-Za-z][A-Za-z-]+$/.test(w) && !STOP.test(w)))];
  const questions = [];
  candidates.slice(0, 15).forEach((text, i) => {
    const concept = (text.split(/[:=,]/)[0].split(/\s+/).slice(0, 4).join(' ') || 'Key concept').slice(0, 60);
    const num = text.match(/-?\d+(\.\d+)?/);
    if (num && i % 2 === 1) {
      questions.push({ type: 'num', q: `Fill in the missing number: ${text.replace(num[0], '___')}`.slice(0, 500), answer: num[0], concept,
        clues: [`Recall the rule or value for "${concept}" from the lesson notes.`, 'Check the units and what quantity the blank represents.', 'Write out the full statement and solve for the blank.'] });
      return;
    }
    const words = text.split(/\s+/);
    const target = words.find(w => w.replace(/[^\w-]/g, '').length > 4 && !STOP.test(w.replace(/[^\w-]/g, '')));
    const answer = target && target.replace(/[^\w-]/g, '');
    if (!answer) return;
    const distractors = vocab.filter(w => w.toLowerCase() !== answer.toLowerCase()).sort(() => Math.random() - 0.5).slice(0, 3);
    if (distractors.length < 3) return;
    const options = [answer, ...distractors].sort(() => Math.random() - 0.5);
    questions.push({ type: 'mcq', q: `Which term completes the statement? ${text.replace(target, '___')}`.slice(0, 500), options, answer, concept,
      clues: [`Think about the definition of "${concept}".`, 'Eliminate options that do not fit the grammar or units of the sentence.', `The missing term has ${answer.length} letters.`] });
  });
  return { cheat: cheat.length ? cheat : ['Key concepts from notes'], questions, source: 'fallback' };
}

// Repair common model slips before validating (e.g. an expression answer marked as "num").
function repair(item) {
  if (!item || typeof item !== 'object') return item;
  const q = { ...item };
  if (typeof q.answer === 'number') q.answer = String(q.answer);
  if (Array.isArray(q.options)) q.options = q.options.map(o => String(o).trim());
  if (typeof q.answer === 'string') q.answer = q.answer.trim();
  if (Array.isArray(q.clues) && q.clues.length > 3) q.clues = q.clues.slice(0, 3);
  if (q.type === 'num' && q.answer !== undefined && !Number.isFinite(Number(q.answer))) {
    const m = String(q.answer).replace(/,/g, '').match(/^\s*(-?\d+(?:\.\d+)?)\s*[a-zA-Z%°]*\s*$/);
    if (m) q.answer = m[1];
    else if (Array.isArray(q.options) && q.options.length === 4) q.type = 'mcq';
  }
  if (q.type === 'mcq' && Array.isArray(q.options) && !q.options.includes(q.answer)) {
    const norm = v => String(v).replace(/\s+/g, '').toLowerCase();
    const hit = q.options.find(o => norm(o) === norm(q.answer));
    if (hit) q.answer = hit;
  }
  if (q.type === 'num') delete q.options;
  // Safety net: if a clue still contains the final answer, hide it.
  if (Array.isArray(q.clues) && typeof q.answer === 'string' && q.answer) {
    const ans = q.answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (q.type === 'num') {
      const re = new RegExp('(=\\s*)' + ans + '(?![\\w.])', 'g');
      q.clues = q.clues.map(c => String(c).replace(re, '$1?'));
    } else {
      const re = new RegExp(ans.replace(/\\ /g, ' ').replace(/\s+/g, '\\s*'), 'gi');
      q.clues = q.clues.map(c => String(c).replace(re, '?'));
    }
  }
  return q;
}

const MIN_QUESTIONS = 6;
function parseQuestions(arr) {
  if (!Array.isArray(arr)) throw new Error('questions missing');
  const ok = [];
  for (const item of arr) {
    const r = Question.safeParse(repair(item));
    if (r.success) ok.push(r.data);
    else console.log('AI question rejected: ' + r.error.issues.map(i => i.path.join('.') + ' ' + i.message).join('; '));
  }
  console.log('AI questions valid: ' + ok.length + ' of ' + arr.length);
  if (ok.length < MIN_QUESTIONS) throw new Error('only ' + ok.length + ' valid questions');
  return ok.slice(0, 15);
}

async function callGroq(notes, groqKey, attempt) {
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(attempt === 1 ? 55000 : 40000),
    headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + groqKey },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      temperature: attempt === 1 ? 0.4 : 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: 'You are an experienced STEM teacher who writes rigorous, calculation-based practice problems with carefully checked answers. Output ONLY valid JSON.' },
        { role: 'user', content: PROMPT + notes.slice(0, 8000) }
      ]
    })
  });
  if (!r.ok) throw new Error('Groq API returned status ' + r.status);
  const j = await r.json();
  const text = (j.choices?.[0]?.message?.content || '').replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(text);
  const questions = parseQuestions(parsed.questions);
  const cheat = (Array.isArray(parsed.cheat) ? parsed.cheat : []).map(String).slice(0, 10);
  return { cheat, questions, source: 'ai' };
}

async function generate(notes) {
  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    const started = Date.now();
    for (const attempt of [1, 2]) {
      if (attempt === 2 && Date.now() - started > 55000) break; // no time left for a retry
      try {
        return await callGroq(notes, groqKey, attempt);
      } catch (e) {
        console.error('Groq AI attempt ' + attempt + ' failed: ' + e.message);
      }
    }
  }
  console.log('Using offline fallback generator');
  return generateFallback(notes);
}

async function askAssistant(prompt) {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) return 'AI Assistant is currently offline. Please configure GROQ_API_KEY.';
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + groqKey },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: 'You are TutorPulse AI Study Buddy. Help students understand STEM concepts, study methods, formulas, and conceptual intuition. Be encouraging, concise, and pedagogical. Never solve active exam questions directly; instead, guide their thinking with analogies.' },
          { role: 'user', content: prompt }
        ]
      })
    });
    if (r.ok) {
      const j = await r.json();
      return j.choices?.[0]?.message?.content || 'I am ready to help you with your STEM studies!';
    }
  } catch (err) {
    return 'Could not reach AI Assistant: ' + err.message;
  }
  return 'AI Assistant is temporarily unavailable.';
}

async function generateFeedbackTemplate(studentName, areaToImprove) {
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey) {
    return `Hi ${studentName}, great effort on your recent practice. I noticed you might benefit from reviewing ${areaToImprove || 'core fundamentals'}. Let's connect during our upcoming check-in to walk through a few problems together!`;
  }
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + groqKey },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
        messages: [
          { role: 'system', content: 'You are an encouraging STEM teacher writing brief, actionable feedback to a student. Keep it warm, constructive, and under 3 sentences.' },
          { role: 'user', content: `Write personalized teacher feedback for student "${studentName}" who needs improvement in "${areaToImprove || 'problem-solving strategy'}". Mention arranging a brief meeting to support them.` }
        ]
      })
    });
    if (r.ok) {
      const j = await r.json();
      return j.choices?.[0]?.message?.content?.trim() || `Hi ${studentName}, let's work together on ${areaToImprove}!`;
    }
  } catch (e) {}
  return `Hi ${studentName}, you did solid work on your practice set! I noticed some areas to improve in ${areaToImprove || 'recent concepts'}. Let's set up a quick 1-on-1 check-in to strengthen this topic.`;
}

module.exports = { generate, askAssistant, generateFeedbackTemplate, Question };

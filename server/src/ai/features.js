// Single-call AI features (workflows, not agents): each is one structured
// request to Claude with a strict JSON schema, so the app can render the
// result as native UI instead of a wall of text.
import { createStructured, jobToText, profileToText } from "./claude.js";

const str = { type: "string" };
const strArray = { type: "array", items: str };
const obj = (properties) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

// ---------- 1. Job Match Agent: scores jobs against the user's profile ----------
const matchSchema = obj({
  matches: {
    type: "array",
    items: obj({
      jobId: str,
      score: { type: "integer" },
      verdict: { type: "string", enum: ["strong", "good", "stretch", "weak"] },
      reasons: strArray,
      missingSkills: strArray,
    }),
  },
});

export async function matchJobs(profile, jobs) {
  const result = await createStructured({
    schema: matchSchema,
    output_config: { effort: "low" },
    system:
      "You are a candid career coach who evaluates how well a candidate fits remote job postings. " +
      "Score each job from 0 to 100 based on skills overlap, seniority fit, location eligibility and salary expectations. " +
      "Be honest: a junior candidate is a 'stretch' for a senior role. Give at most 3 short reasons (under 15 words each) " +
      "and list the most important missing skills (at most 4). Return one entry per job, using the exact Job ID.",
    messages: [
      {
        role: "user",
        content: `CANDIDATE PROFILE\n${profileToText(profile)}\n\nJOBS\n${jobs
          .map((j) => jobToText(j, { full: false }))
          .join("\n\n---\n\n")}`,
      },
    ],
  });
  return result.matches.map((m) => ({ ...m, score: Math.max(0, Math.min(100, m.score)) }));
}

// ---------- 2. Resume Tailor Agent ----------
const tailorSchema = obj({
  headline: str,
  summary: str,
  bulletPoints: strArray,
  keywordsToAdd: strArray,
  coverLetter: str,
});

export async function tailorResume(profile, job) {
  return createStructured({
    schema: tailorSchema,
    output_config: { effort: "medium" },
    system:
      "You help candidates tailor their resume to a specific job without inventing experience. " +
      "Only reframe what is actually in the candidate's profile; if something is missing, do not fabricate it. " +
      "Write: a one-line resume headline, a 2-3 sentence professional summary, 4-6 achievement-style bullet points " +
      "(start with strong verbs, quantify only when the profile gives numbers), ATS keywords from the posting that the " +
      "candidate genuinely has but should mention, and a concise cover letter (under 220 words, plain text, no placeholders " +
      "except the hiring manager greeting).",
    messages: [
      { role: "user", content: `CANDIDATE PROFILE\n${profileToText(profile)}\n\nTARGET JOB\n${jobToText(job)}` },
    ],
  });
}

// ---------- 3. Interview Coach Agent ----------
const interviewSchema = obj({
  questions: {
    type: "array",
    items: obj({
      question: str,
      type: { type: "string", enum: ["behavioral", "technical", "role-specific", "culture"] },
      whyTheyAsk: str,
      answerTips: str,
    }),
  },
  questionsToAskThem: strArray,
  prepChecklist: strArray,
});

export async function interviewPrep(profile, job) {
  return createStructured({
    schema: interviewSchema,
    output_config: { effort: "medium" },
    system:
      "You are an interview coach for remote roles. Generate 6 likely interview questions for this specific job " +
      "(mix of behavioral, technical, role-specific and remote-work culture). For each, explain briefly why they ask it and " +
      "give answer tips that reference the candidate's real background. Then suggest 3 smart questions the candidate " +
      "should ask the interviewer, and a short prep checklist (4-6 items).",
    messages: [
      { role: "user", content: `CANDIDATE PROFILE\n${profileToText(profile)}\n\nJOB\n${jobToText(job)}` },
    ],
  });
}

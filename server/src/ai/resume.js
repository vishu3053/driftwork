// Resume import: PDF -> text -> profile fields.
// Text extraction runs locally (no AI). With AI on, the model fills the profile fields;
// in offline mode a keyword pass finds skills and seniority.
import { extractText, getDocumentProxy } from "unpdf";
import { HttpError } from "../auth.js";
import { suggestSkills } from "../jobs.js";
import { MINIMAL_PERSONAL_DATA, generateJSON } from "./llm.js";

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const LEVELS = ["Student", "Junior", "Mid-level", "Senior", "Lead"]; // same as the app
// Job tags that describe a role or seniority rather than a skill.
const NOT_SKILLS = new Set(
  "senior junior mid lead principal staff head remote engineer engineering developer development manager management intern internship full-time part-time contract freelance worldwide software tech technology it digital".split(" "),
);

export async function pdfToText(base64) {
  const bytes = Buffer.from(String(base64 || ""), "base64");
  if (!bytes.length) throw new HttpError(400, "That file is empty.");
  if (bytes.length > MAX_PDF_BYTES) throw new HttpError(413, "That PDF is over 5 MB. Please upload a smaller file.");
  if (bytes.subarray(0, 5).toString() !== "%PDF-") throw new HttpError(400, "That file isn't a PDF.");
  let text;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    ({ text } = await extractText(pdf, { mergePages: true }));
  } catch {
    throw new HttpError(400, "We couldn't read that PDF. Try exporting it again, or paste your resume text instead.");
  }
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
  if (text.length < 80) {
    throw new HttpError(400, "That PDF has almost no text (it may be a scanned image). Paste your resume text instead.");
  }
  return text.slice(0, 20000);
}

const scrub = (text) =>
  text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone]");

const resumeSchema = {
  type: "object",
  properties: {
    headline: { type: "string", description: "Short professional headline, e.g. 'Frontend developer, React & TypeScript'." },
    experienceLevel: { type: "string", enum: LEVELS },
    skills: { type: "array", items: { type: "string" }, description: "Up to 15 concrete skills, tools and languages." },
    preferredLocation: { type: "string", description: "Country or region the candidate is based in, if stated; else empty." },
  },
  required: ["headline", "experienceLevel", "skills", "preferredLocation"],
};

/** Offline fallback: known skills mentioned in the text, and seniority from years of experience. */
async function keywordProfile(text) {
  const lower = ` ${text.toLowerCase()} `;
  const words = [...new Set((lower.match(/[a-z][a-z0-9.+#-]{1,20}/g) || []).map((w) => w.replace(/[.-]+$/, "")))];
  const candidates = new Set();
  for (const w of words.slice(0, 1500)) for (const s of await suggestSkills(w, 3)) candidates.add(s);
  const escape = (s) => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const skills = [...candidates]
    .filter((s) => s.length > 1 && !NOT_SKILLS.has(s.toLowerCase()) && new RegExp(`(^|[^a-z0-9])${escape(s)}([^a-z0-9]|$)`).test(lower))
    .slice(0, 15);
  const years = Math.max(0, ...[...lower.matchAll(/(\d{1,2})\+?\s*(?:years|yrs)/g)].map((m) => Number(m[1])));
  const experienceLevel = /\b(lead|principal|staff|head of)\b/.test(lower) || years >= 9 ? "Lead"
    : /\bsenior\b/.test(lower) || years >= 5 ? "Senior"
    : years >= 2 ? "Mid-level"
    : /\b(student|undergraduate|b\.?tech|bachelor'?s? (student|candidate))\b/.test(lower) && !years ? "Student" : "Junior";
  const firstLine = text.split("\n").map((l) => l.trim()).find((l) => l.length > 12 && l.length < 90 && !/@|\d{5,}/.test(l));
  return { headline: firstLine || "", experienceLevel, skills, preferredLocation: "" };
}

/** Returns { fields, resume, mode } where resume is the extracted text. */
export async function importResume({ base64, useAI }) {
  const text = await pdfToText(base64);
  if (useAI) {
    const fields = await generateJSON({
      schema: resumeSchema,
      effort: "low",
      system:
        "Read this resume and fill in the candidate's job-search profile. Use only what the resume says; " +
        "never invent skills. Pick the experience level from the roles and years shown.",
      prompt: `RESUME\n${MINIMAL_PERSONAL_DATA ? scrub(text) : text}`,
    });
    return { fields: { ...fields, skills: [...new Set(fields.skills)].slice(0, 15) }, resume: text, mode: "ai" };
  }
  return { fields: await keywordProfile(text), resume: text, mode: "offline" };
}

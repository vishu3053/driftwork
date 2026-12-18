// Prompt-friendly text for profiles and jobs, shared by every provider.
//
// `minimal: true` sends less personal detail: no name, and emails, phone numbers and
// links removed from the resume. It's used for Gemini's free tier, whose terms say
// prompts may be reviewed and used by Google, and ask apps not to send personal info.

const scrubContactDetails = (text) =>
  String(text)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email removed]")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link removed]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[phone removed]");

/** Compact, prompt-friendly view of a user profile. */
export function profileToText(profile = {}, { minimal = false } = {}) {
  const lines = [
    !minimal && profile.name && `Name: ${profile.name}`,
    profile.headline && `Headline: ${profile.headline}`,
    profile.experienceLevel && `Experience level: ${profile.experienceLevel}`,
    profile.skills?.length && `Skills: ${profile.skills.join(", ")}`,
    profile.preferredLocation && `Preferred location/time zone: ${profile.preferredLocation}`,
    profile.timeZone && `Time zone: ${profile.timeZone}`,
    profile.desiredSalary && `Desired salary: ${profile.desiredSalary}${profile.salaryCurrency ? ` (${profile.salaryCurrency})` : ""}`,
    profile.needsVisaSponsorship && "Needs visa sponsorship: yes",
    profile.resume && `Resume:\n${minimal ? scrubContactDetails(profile.resume) : profile.resume}`,
  ].filter(Boolean);
  return lines.length ? lines.join("\n") : "The user has not filled in a profile yet.";
}

/** Compact view of a job for prompts. */
export function jobToText(job, { full = true } = {}) {
  return [
    `Job ID: ${job.id}`,
    `Title: ${job.title}`,
    `Company: ${job.company}`,
    `Category: ${job.category}`,
    `Type: ${job.jobType}`,
    `Location: ${job.location}`,
    job.salary && `Salary: ${job.salary}`,
    job.tags?.length && `Tags: ${job.tags.join(", ")}`,
    full ? `Description:\n${job.description}` : `Summary: ${job.description.slice(0, 600)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

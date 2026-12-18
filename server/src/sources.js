// Free, keyless remote-job APIs and how to turn each into Driftwork's job shape.
//
// Every source asks for the same thing in return: credit it by name and send
// applicants to its original listing URL. Each job keeps `source` + `url` so the
// app can do both. `everyHours` keeps us well inside each API's fair-use limits.

const UA = { 'User-Agent': 'Driftwork/1.0 (remote jobs aggregator; open-source student project)' };

export function stripHtml(html = '') {
  // Some feeds entity-escape their HTML (&lt;p&gt;), so decode those first.
  const decoded = String(html).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  return decoded
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d|div|ul|ol)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#0?39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8211;|&ndash;/g, '–')
    .replace(/&#8212;|&mdash;/g, '—')
    .replace(/&#\d+;/g, '')
    .replace(/&nbsp;/g, ' ') // again, for double-escaped feeds
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function parseSalaryText(text = '') {
  const nums = [...String(text).replace(/,/g, '').matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)]
    .map(([, n, k]) => Number(n) * (k ? 1000 : 1))
    .filter((n) => n >= 1000);
  if (!nums.length) return { salaryMin: null, salaryMax: null };
  return { salaryMin: Math.min(...nums), salaryMax: Math.max(...nums) };
}

function formatSalary(min, max, currency = 'USD') {
  if (!min && !max) return '';
  const sym = { USD: '$', EUR: '€', GBP: '£' }[currency] ?? `${currency} `;
  const k = (n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
  return min && max && min !== max ? `${sym}${k(min)} – ${sym}${k(max)}` : `${sym}${k(min || max)}`;
}

function jobType(text = '') {
  const t = String(text).toLowerCase();
  if (t.includes('part')) return 'part_time';
  if (t.includes('contract')) return 'contract';
  if (t.includes('freelance')) return 'freelance';
  if (t.includes('intern')) return 'internship';
  return 'full_time';
}

// One shared category list across all sources.
const CATEGORY_RULES = [
  ['Software Development', /(software|developer|engineer|frontend|front-end|backend|back-end|full[- ]?stack|programming|ios|android|mobile|react|python|java\b|golang|ruby|php|web dev)/],
  ['DevOps & Cloud', /(devops|sre\b|site reliability|cloud|infrastructure|platform engineer|sysadmin|kubernetes)/],
  ['Data & AI', /(data|machine learning|\bml\b|\bai\b|analytics|analyst|scientist|llm)/],
  ['Design', /(design|ux|ui\b|figma|creative|illustrat)/],
  ['Product', /(product manager|product owner|product management|\bproduct\b)/],
  ['Marketing', /(marketing|seo|growth|content|social media|brand|copywrit)/],
  ['Sales', /(sales|account executive|business development|account manager|\bsdr\b|\bbdr\b)/],
  ['Customer Support', /(support|customer success|customer service|customer experience|helpdesk|service desk)/],
  ['Finance & Legal', /(finance|accounting|accountant|payroll|legal|lawyer|compliance|bookkeep)/],
  ['People & HR', /(hr\b|human resources|recruit|talent|people ops)/],
  ['Writing', /(writer|writing|editor|documentation|translator)/],
  ['Operations', /(operations|project manager|program manager|assistant|admin)/],
];

export function categorize(...texts) {
  const hay = texts.flat().filter(Boolean).join(' ').toLowerCase();
  for (const [name, re] of CATEGORY_RULES) if (re.test(hay)) return name;
  return 'Other';
}

const toIso = (v) => {
  if (!v) return new Date().toISOString();
  const d = typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
};

const cleanTags = (tags) =>
  [...new Set((tags || []).map((t) => String(t).toLowerCase().replace(/-/g, ' ').trim()).filter(Boolean))].slice(0, 8);

async function getJson(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const SOURCES = [
  {
    name: 'Remotive',
    site: 'https://remotive.com',
    everyHours: 6, // Remotive asks for at most ~4 requests a day
    async fetch() {
      const data = await getJson('https://remotive.com/api/remote-jobs');
      return (data.jobs || []).map((j) => {
        const salary = parseSalaryText(j.salary);
        return {
          id: `remotive-${j.id}`,
          title: j.title,
          company: j.company_name,
          companyLogo: j.company_logo || null,
          category: categorize(j.category, j.title),
          jobType: jobType(j.job_type),
          location: j.candidate_required_location || 'Worldwide',
          salary: j.salary || '',
          ...salary,
          tags: cleanTags(j.tags),
          publishedAt: toIso(j.publication_date),
          url: j.url,
          description: stripHtml(j.description),
        };
      });
    },
  },
  {
    name: 'Remote OK',
    site: 'https://remoteok.com',
    everyHours: 3,
    async fetch() {
      const data = await getJson('https://remoteok.com/api');
      return data
        .filter((j) => j.id && j.position)
        .map((j) => ({
          id: `remoteok-${j.id}`,
          title: j.position,
          company: j.company,
          companyLogo: j.company_logo || j.logo || null,
          category: categorize(j.tags, j.position),
          jobType: 'full_time',
          location: j.location || 'Worldwide',
          salary: formatSalary(j.salary_min, j.salary_max),
          salaryMin: j.salary_min || null,
          salaryMax: j.salary_max || null,
          tags: cleanTags(j.tags),
          publishedAt: toIso(j.date || j.epoch),
          url: j.url,
          description: stripHtml(j.description),
        }));
    },
  },
  {
    name: 'Jobicy',
    site: 'https://jobicy.com',
    everyHours: 3,
    async fetch() {
      const data = await getJson('https://jobicy.com/api/jobs?count=50');
      return (data.jobs || []).map((j) => {
        const yearly = j.salaryPeriod === 'yearly' || j.salaryPeriod === 'annual';
        return {
          id: `jobicy-${j.id}`,
          title: j.jobTitle,
          company: j.companyName,
          companyLogo: j.companyLogo || null,
          category: categorize(j.jobIndustry, j.jobTitle),
          jobType: jobType((j.jobType || []).join(' ')),
          location: j.jobGeo || 'Worldwide',
          salary: yearly ? formatSalary(j.salaryMin, j.salaryMax, j.salaryCurrency) : '',
          salaryMin: yearly ? j.salaryMin || null : null,
          salaryMax: yearly ? j.salaryMax || null : null,
          tags: cleanTags([...(j.jobIndustry || []), j.jobLevel]),
          publishedAt: toIso(j.pubDate),
          url: j.url,
          description: stripHtml(j.jobDescription || j.jobExcerpt),
        };
      });
    },
  },
  {
    name: 'Himalayas',
    site: 'https://himalayas.app',
    everyHours: 3,
    async fetch() {
      const data = await getJson('https://himalayas.app/jobs/api?limit=60');
      return (data.jobs || []).map((j) => {
        const yearly = j.salaryPeriod === 'annual' || j.salaryPeriod === 'yearly';
        return {
          id: `himalayas-${Buffer.from(j.guid || j.applicationLink).toString('base64url').slice(-24)}`,
          title: j.title,
          company: j.companyName,
          companyLogo: j.companyLogo || null,
          category: categorize(j.parentCategories, j.categories, j.title),
          jobType: jobType(j.employmentType),
          location: j.locationRestrictions?.length ? j.locationRestrictions.join(', ') : 'Worldwide',
          salary: yearly ? formatSalary(j.minSalary, j.maxSalary, j.currency) : '',
          salaryMin: yearly && j.currency === 'USD' ? j.minSalary || null : null,
          salaryMax: yearly && j.currency === 'USD' ? j.maxSalary || null : null,
          tags: cleanTags([...(j.categories || []).slice(0, 4), ...(j.seniority || [])]),
          publishedAt: toIso(j.pubDate),
          url: j.applicationLink || j.guid,
          description: stripHtml(j.description || j.excerpt),
        };
      });
    },
  },
  {
    name: 'Working Nomads',
    site: 'https://www.workingnomads.com',
    everyHours: 3,
    async fetch() {
      const data = await getJson('https://www.workingnomads.com/api/exposed_jobs/');
      return data.map((j) => ({
        id: `wn-${(j.url.match(/(\d+)\/?$/) || [, j.url])[1]}`,
        title: j.title,
        company: j.company_name,
        companyLogo: null,
        category: categorize(j.category_name, j.title),
        jobType: 'full_time',
        location: j.location || 'Worldwide',
        salary: '',
        salaryMin: null,
        salaryMax: null,
        tags: cleanTags(String(j.tags || '').split(',')),
        publishedAt: toIso(j.pub_date),
        url: j.url,
        description: stripHtml(j.description),
      }));
    },
  },
  {
    name: 'Arbeitnow',
    site: 'https://www.arbeitnow.com',
    everyHours: 3,
    async fetch() {
      const data = await getJson('https://www.arbeitnow.com/api/job-board-api');
      return (data.data || [])
        .filter((j) => j.remote) // the board mixes in on-site jobs; keep remote only
        .map((j) => ({
          id: `arbeitnow-${j.slug}`,
          title: j.title,
          company: j.company_name,
          companyLogo: null,
          category: categorize(j.tags, j.title),
          jobType: jobType((j.job_types || []).join(' ')),
          location: j.location || 'Remote (Europe)',
          salary: '',
          salaryMin: null,
          salaryMax: null,
          tags: cleanTags(j.tags),
          publishedAt: toIso(j.created_at),
          url: j.url,
          description: stripHtml(j.description),
        }));
    },
  },
];

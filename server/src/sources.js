// Remote-job sources and how to turn each into Driftwork's job shape.
//
// - Job boards with free, keyless APIs (Remotive, Remote OK, …): credit them by name and send
//   applicants to the original listing URL. Each job keeps `source` + `url` so the app can do both.
// - Company career sites hosted on Greenhouse, Ashby and Lever, through their public job-board APIs.
// - Hacker News "Who is hiring?" (remote posts), through the public Algolia HN API.
// - Adzuna, only when the server has its own free API key (ADZUNA_APP_ID / ADZUNA_APP_KEY).
// `everyHours` keeps us well inside each API's fair-use limits.
// LinkedIn has no public jobs API and its terms forbid scraping, so it isn't a source.

const UA = { 'User-Agent': 'Driftwork/1.0 (remote jobs aggregator; open-source student project)' };

// Decodes a numeric HTML entity (&#39; or &#x2F;), dropping control characters and anything invalid.
const safeChar = (code) => (Number.isInteger(code) && code >= 32 && code <= 0x10ffff && code !== 0x7f ? String.fromCodePoint(code) : '');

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
    .replace(/&#(\d+);/g, (_, n) => safeChar(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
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
  const sym = { USD: '$', EUR: '€', GBP: '£', INR: '₹', CAD: 'CA$', AUD: 'A$' }[currency] ?? `${currency} `;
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

/** Runs fn over items, a few at a time, so we don't hammer one API with dozens of requests at once. */
async function mapLimit(items, limit, fn) {
  const out = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]).catch((err) => {
        console.warn(`[jobs] ${items[i].slug || items[i]}: ${err.message}`);
        return [];
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out.flat();
}

// ---------- Company career sites ----------
// Remote-friendly tech companies whose public job boards were checked to have remote roles.
// Add more with COMPANY_BOARDS=greenhouse:slug,ashby:slug,lever:slug in server/.env.
const COMPANY_BOARDS = {
  greenhouse: ['gitlab', 'stripe', 'datadog', 'reddit', 'twilio', 'gusto', 'coinbase', 'dropbox', 'grafanalabs', 'canonical', 'mozilla',
    'samsara', 'instacart', 'anthropic', 'vercel', 'airtable', 'discord', 'netlify', 'wikimedia', 'okta', 'cloudflare', 'duolingo'],
  ashby: ['supabase', 'linear', 'ramp', 'posthog', 'replit', 'notion', 'openai', 'vanta', 'oyster', 'clickup', 'buffer', 'zapier'],
  lever: ['outreach'],
};
for (const entry of String(process.env.COMPANY_BOARDS || '').split(',')) {
  const [ats, slug] = entry.trim().toLowerCase().split(':');
  if (COMPANY_BOARDS[ats] && /^[a-z0-9-]+$/.test(slug || '') && !COMPANY_BOARDS[ats].includes(slug)) COMPANY_BOARDS[ats].push(slug);
}
const PER_COMPANY = 25; // newest remote roles per company, so a few big employers don't flood the feed
const REMOTE_TEXT = /\b(remote|anywhere|worldwide|distributed|work from home)\b/i;
const newestRemote = (jobs) => jobs.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, PER_COMPANY);
const companySite = { source: 'Company site' };
// The company's own department ("Marketing") says more than words in the title ("Analyst Relations").
const categorizeBy = (departments, title) => {
  const fromDept = categorize(departments);
  return fromDept !== 'Other' ? fromDept : categorize(title);
};

async function greenhouseBoard(slug) {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
  return newestRemote(
    (data.jobs || [])
      .filter((j) => REMOTE_TEXT.test(j.location?.name || ''))
      .map((j) => {
        const description = stripHtml(j.content);
        const company = j.company_name || slug;
        return {
          id: `gh-${slug}-${j.id}`,
          title: j.title,
          company,
          companyLogo: null,
          category: categorizeBy(j.departments?.map((d) => d.name), j.title),
          jobType: jobType(j.title),
          location: j.location?.name || 'Remote',
          salary: '',
          salaryMin: null,
          salaryMax: null,
          tags: cleanTags(j.departments?.map((d) => d.name)),
          publishedAt: toIso(j.first_published || j.updated_at),
          url: j.absolute_url,
          description,
          ...companySite,
        };
      }),
  );
}

async function ashbyBoard(slug) {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${slug}?includeCompensation=true`);
  return newestRemote(
    (data.jobs || [])
      // isRemote is also true for hybrid roles, so go by workplaceType (or the location text when it's missing).
      .filter((j) => j.isListed !== false && (j.workplaceType === 'Remote' || (!j.workplaceType && j.isRemote && REMOTE_TEXT.test(j.location || ''))))
      .map((j) => ({
        id: `ashby-${slug}-${j.id}`,
        title: j.title,
        company: data.organizationName || slug.charAt(0).toUpperCase() + slug.slice(1),
        companyLogo: null,
        category: categorizeBy([j.department, j.team], j.title),
        jobType: jobType(j.employmentType),
        location: [j.location, ...(j.secondaryLocations || []).map((l) => l.location)].filter(Boolean).join(', ') || 'Remote',
        salary: j.compensation?.compensationTierSummary || '',
        salaryMin: null,
        salaryMax: null,
        tags: cleanTags([j.department, j.team]),
        publishedAt: toIso(j.publishedAt),
        url: j.jobUrl,
        description: j.descriptionPlain || stripHtml(j.descriptionHtml),
        ...companySite,
      })),
  );
}

async function leverBoard(slug) {
  const data = await getJson(`https://api.lever.co/v0/postings/${slug}?mode=json`);
  return newestRemote(
    (Array.isArray(data) ? data : [])
      .filter((j) => j.workplaceType === 'remote' || REMOTE_TEXT.test(j.categories?.location || ''))
      .map((j) => {
        const range = j.salaryRange;
        const yearly = range && /year|annual/i.test(range.interval || '');
        return {
          id: `lever-${slug}-${j.id}`,
          title: j.text,
          company: slug.charAt(0).toUpperCase() + slug.slice(1),
          companyLogo: null,
          category: categorizeBy([j.categories?.team, j.categories?.department], j.text),
          jobType: jobType(j.categories?.commitment),
          location: j.categories?.allLocations?.join(', ') || j.categories?.location || 'Remote',
          salary: yearly ? formatSalary(range.min, range.max, range.currency) : '',
          salaryMin: yearly && range.currency === 'USD' ? range.min || null : null,
          salaryMax: yearly && range.currency === 'USD' ? range.max || null : null,
          tags: cleanTags([j.categories?.team, j.categories?.department]),
          publishedAt: toIso(j.createdAt),
          url: j.hostedUrl,
          description: [j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${stripHtml(l.content)}`), j.additionalPlain].filter(Boolean).join('\n\n'),
          ...companySite,
        };
      }),
  );
}

// Company names in Greenhouse come from the API; Ashby/Lever slugs get nicer names here.
const COMPANY_NAMES = { openai: 'OpenAI', posthog: 'PostHog', clickup: 'ClickUp', grafanalabs: 'Grafana Labs' };
const named = (jobs) => jobs.map((j) => ({ ...j, company: COMPANY_NAMES[j.company.toLowerCase()] || j.company }));

// ---------- Hacker News "Who is hiring?" ----------
const HN_ROLE = /(engineer|developer|designer|manager|scientist|analyst|lead|founding|architect|\bsre\b|devops|product|marketing|sales|support|writer|recruiter|head of|director|intern|\bcto\b|programmer|researcher|roles|positions|hiring)/i;
const HN_LOCATION = /(remote|onsite|on-site|hybrid|worldwide|anywhere|\b(us|usa|uk|eu|emea|europe|canada|india|germany|berlin|london|nyc|sf)\b)/i;

function parseHnPost(comment) {
  const html = String(comment.text || '');
  const firstLine = stripHtml(html.split(/<p>/i)[0]).replace(/\s+/g, ' ').trim();
  if (!firstLine.includes('|') || !/remote/i.test(firstLine)) return null;
  const parts = firstLine.split('|').map((p) => p.trim()).filter(Boolean);
  const company = parts[0].replace(/\s*\(?https?:\/\/\S+\)?/g, '').replace(/[\s:–-]+$/, '').trim();
  if (!company || company.length > 60 || /seeking work|seeking freelancer|for hire/i.test(company)) return null; // people looking for work, not jobs
  const rest = parts.slice(1);
  const title = rest.find((p) => HN_ROLE.test(p) && p.length < 90) || 'Multiple roles';
  const location = rest.find((p) => /remote/i.test(p)) || rest.find((p) => HN_LOCATION.test(p)) || 'Remote';
  const salaryPart = rest.find((p) => /\$\s?\d/.test(p));
  const salary = salaryPart ? parseSalaryText(salaryPart) : { salaryMin: null, salaryMax: null };
  return {
    id: `hn-${comment.id}`,
    title: title.replace(/\s+/g, ' '),
    company,
    companyLogo: null,
    category: categorize(title),
    jobType: jobType(rest.join(' ')),
    location: location.length > 80 ? 'Remote' : location,
    salary: salaryPart || '',
    ...salary,
    tags: [],
    publishedAt: toIso(comment.created_at),
    url: `https://news.ycombinator.com/item?id=${comment.id}`,
    description: stripHtml(html.replace(/<p>/gi, '\n\n')),
  };
}

// ---------- Adzuna (optional, needs a free key) ----------
const ADZUNA_SITES = { gb: 'https://www.adzuna.co.uk', us: 'https://www.adzuna.com', in: 'https://www.adzuna.in' };
const ADZUNA_CURRENCY = { gb: 'GBP', us: 'USD', in: 'INR' };
const adzunaReady = Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);

async function adzunaCountry(country) {
  const what = process.env.ADZUNA_WHAT || 'remote developer';
  const out = [];
  for (const page of [1, 2]) {
    const params = new URLSearchParams({
      app_id: process.env.ADZUNA_APP_ID,
      app_key: process.env.ADZUNA_APP_KEY,
      results_per_page: '50',
      what,
      'content-type': 'application/json',
    });
    const data = await getJson(`https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params}`);
    for (const j of data.results || []) {
      const text = `${j.title} ${j.description}`;
      if (!/remote|work from home|wfh|anywhere/i.test(text)) continue;
      const real = j.salary_is_predicted === 0 || j.salary_is_predicted === '0';
      const currency = ADZUNA_CURRENCY[country];
      out.push({
        id: `adzuna-${country}-${j.id}`,
        title: stripHtml(j.title),
        company: j.company?.display_name || 'Company on Adzuna',
        companyLogo: null,
        category: categorize(j.category?.label, j.title),
        jobType: jobType(j.contract_time),
        location: j.location?.display_name || country.toUpperCase(),
        salary: real ? formatSalary(j.salary_min, j.salary_max, currency) : '',
        salaryMin: real && currency === 'USD' ? j.salary_min || null : null,
        salaryMax: real && currency === 'USD' ? j.salary_max || null : null,
        tags: [],
        publishedAt: toIso(j.created),
        url: j.redirect_url,
        description: stripHtml(j.description),
        // Adzuna's terms: label each listing "Adzuna", linked to its (local) site.
        sourceUrl: ADZUNA_SITES[country] || ADZUNA_SITES.gb,
      });
    }
    if ((data.results || []).length < 50) break;
  }
  return out;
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
  {
    name: 'Greenhouse company sites',
    site: 'https://www.greenhouse.com',
    everyHours: 6,
    async fetch() {
      return named(await mapLimit(COMPANY_BOARDS.greenhouse, 4, greenhouseBoard));
    },
  },
  {
    name: 'Ashby company sites',
    site: 'https://www.ashbyhq.com',
    everyHours: 6,
    async fetch() {
      return named(await mapLimit(COMPANY_BOARDS.ashby, 4, ashbyBoard));
    },
  },
  {
    name: 'Lever company sites',
    site: 'https://www.lever.co',
    everyHours: 6,
    async fetch() {
      return named(await mapLimit(COMPANY_BOARDS.lever, 4, leverBoard));
    },
  },
  {
    name: 'Hacker News',
    site: 'https://news.ycombinator.com',
    everyHours: 12,
    async fetch() {
      // The newest monthly "Ask HN: Who is hiring?" thread, posted by the whoishiring account.
      const search = await getJson('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10');
      const thread = (search.hits || []).find((h) => /who is hiring/i.test(h.title || ''));
      if (!thread) return [];
      const item = await getJson(`https://hn.algolia.com/api/v1/items/${thread.objectID}`);
      return (item.children || []).map(parseHnPost).filter(Boolean);
    },
  },
  ...(adzunaReady
    ? [
        {
          name: 'Adzuna',
          site: 'https://www.adzuna.co.uk',
          everyHours: 12,
          async fetch() {
            const countries = String(process.env.ADZUNA_COUNTRIES || 'gb,us,in').split(',').map((c) => c.trim().toLowerCase()).filter((c) => /^[a-z]{2}$/.test(c));
            return mapLimit(countries, 2, adzunaCountry);
          },
        },
      ]
    : []),
];

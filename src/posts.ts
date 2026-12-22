// public/posts/<slug>/index.html (영어판은 public/en/posts/<slug>/) 을 빌드할 때 읽어서 글 목록을 만든다.
// 글 쪽에서 <title>, <meta name="description">, <meta name="post:*"> 만 채우면 홈에 자동으로 올라간다.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LOG, LOGS, logOf } from './logs';

export interface PostInfo {
  slug: string; lang: 'ko' | 'en'; log: string; title: string; description: string; series: string; part: number;
  date: string; time: string; category: string; topic: string; tags: string[]; draft: boolean;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'");

function meta(html: string, name: string): string {
  const re = new RegExp(`<meta\\s+name=["']${name}["']\\s+content=["']([^"']*)["']`, 'i');
  return decode(html.match(re)?.[1]?.trim() ?? '');
}

export function getPosts(lang: 'ko' | 'en' = 'ko'): PostInfo[] {
  const dir = path.join(process.cwd(), 'public', ...(lang === 'en' ? ['en'] : []), 'posts');
  if (!fs.existsSync(dir)) return [];
  const posts = fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'index.html')))
    .map((d) => {
      const html = fs.readFileSync(path.join(dir, d.name, 'index.html'), 'utf8');
      const title = decode(html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? d.name).replace(/\s*·\s*nae\w*log\s*$/, '');
      const log = meta(html, 'post:log');
      return {
        slug: d.name,
        lang,
        log: LOGS.some((l) => l.id === log) ? log : DEFAULT_LOG,
        title,
        description: meta(html, 'description'),
        date: meta(html, 'post:date'),
        // 같은 날짜 안의 순서를 정할 때만 쓰는 선택 값(HH:MM). 없으면 빈 값
        time: meta(html, 'post:time'),
        category: meta(html, 'post:category') || '기타',
        // 시리즈가 아닌 글의 목록 표시용 주제(선택). 없으면 카테고리를 보여 준다
        topic: meta(html, 'post:topic'),
        // 태그는 쉼표로 나눈다. 태그 안의 쉼표는 \, 로 쓴다 (예: Peau noire\, masques blancs)
        tags: meta(html, 'post:tags').split(/(?<!\\),/).map((t) => t.replace(/\\,/g, ',').trim()).filter(Boolean),
        // 시리즈 글의 편 번호. 같은 날짜면 시리즈끼리 모으고 뒤 편이 위로 온다
        series: meta(html, 'post:series'),
        part: Number(meta(html, 'post:part')) || 0,
        draft: meta(html, 'post:draft') === 'true',
      };
    })
    .filter((p) => !p.draft);
  return sortPosts(posts);
}

// 최신 글이 위, 오래된 글이 아래. 같은 날짜의 시리즈 글은 시리즈끼리 모으고 뒤 편이 위로 온다(1편이 맨 아래).
// 같은 날짜에 시리즈가 여럿이면 post:time이 늦은 시리즈가 위, 시각이 같거나 없으면 1편 slug의 알파벳이 뒤인 시리즈가 위.
export function sortPosts(list: PostInfo[]): PostInfo[] {
  const first = new Map<string, string>();
  const latest = new Map<string, string>();
  for (const p of list) {
    if (!p.series) continue;
    const k = `${p.date}|${p.series}`;
    if (!first.has(k) || p.slug < first.get(k)!) first.set(k, p.slug);
    if (!latest.has(k) || p.time > latest.get(k)!) latest.set(k, p.time);
  }
  const key = (p: PostInfo) => `${p.date}|${p.series}`;
  const group = (p: PostInfo) => (p.series ? first.get(key(p))! : p.slug);
  const time = (p: PostInfo) => (p.series ? latest.get(key(p))! : p.time);
  return [...list].sort((a, b) =>
    b.date.localeCompare(a.date) ||
    Number(!!b.series) - Number(!!a.series) ||
    time(b).localeCompare(time(a)) ||
    group(b).localeCompare(group(a)) ||
    b.part - a.part);
}

// 목록 화면에 보일 글. 영어 목록은 영어판이 있는 로그(dev)는 영어 글, 나머지는 한국어 글을 보여 준다.
export function listPosts(lang: 'ko' | 'en', log?: string): PostInfo[] {
  const all = lang === 'en'
    ? sortPosts([...getPosts('en'), ...getPosts('ko').filter((p) => !logOf(p.log).enPosts)])
    : getPosts();
  return all.filter((p) => !log || p.log === log);
}


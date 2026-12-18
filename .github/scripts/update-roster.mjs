#!/usr/bin/env node
/**
 * 选手名册更新脚本（由 .github/workflows/roster.yml 调用）
 *
 * 输入（环境变量）：
 *   ROSTER_PAYLOAD : JSON 字符串 { roster: { active: [...], alumni: [...] }, base_sha, summary }
 *   ROSTER_SUMMARY : 变更摘要（用于 commit message）
 *
 * 本地测试：ROSTER_DRY_RUN=1 ROSTER_ROOT=.preview/xxx ROSTER_PAYLOAD='...' node .github/scripts/update-roster.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const DRY_RUN = process.env.ROSTER_DRY_RUN === '1';
const ROOT = path.resolve(process.env.ROSTER_ROOT || process.cwd());
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 MicaDotaRosterBot/1.0';
const KNOWN_RANKS = {
  '先锋': 'herald',
  '卫士': 'guardian',
  '中军': 'crusader',
  '统帅': 'archon',
  '传奇': 'legend',
  '一代传奇': 'legendary',
  '万古流芳': 'ancient',
  '超凡入圣': 'divine',
  '冠绝一世': 'immortal',
  '未定级': 'unranked'
};
const VALID_RANK_KEYS = /^(herald|guardian|crusader|archon|legend|legendary|ancient|divine|immortal|unranked|tier-[0-7])$/;

function fail(message) {
  console.error('::error::' + String(message || 'Unknown error').replace(/[\r\n]+/g, ' '));
  process.exit(1);
}
function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}
function gitBlobSha(buffer) {
  return crypto.createHash('sha1').update('blob ' + buffer.length + '\u0000').update(buffer).digest('hex');
}
function normalizeRankKey(key, rank) {
  if (key && VALID_RANK_KEYS.test(String(key))) return String(key);
  const r = String(rank || '').trim();
  if (KNOWN_RANKS[r]) return KNOWN_RANKS[r];
  let h = 7;
  for (const ch of r) h = (Math.imul(h, 31) + ch.codePointAt(0)) >>> 0;
  return 'tier-' + (h % 8);
}
function parseSteamInput(input) {
  let s = String(input || '').trim();
  if (!s) throw new Error('Steam 主页链接为空');
  if (/^\d{17}$/.test(s)) return { type: 'profile', value: s };
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch (e) { throw new Error('无法识别 Steam 主页链接：' + input); }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'steamcommunity.com') throw new Error('Steam 主页链接域名应为 steamcommunity.com：' + input);
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] === 'id' && parts[1]) return { type: 'vanity', value: decodeURIComponent(parts[1]) };
  if (parts[0] === 'profiles' && /^\d{17}$/.test(parts[1] || '')) return { type: 'profile', value: parts[1] };
  throw new Error('无法识别 Steam 主页链接，请使用 https://steamcommunity.com/id/自定义链接/ 或 /profiles/7656119... 格式');
}
async function fetchWithRetry(url, options, label) {
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, Object.assign({
        redirect: 'follow',
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          'Accept': '*/*'
        }
      }, options || {}));
      if (res.ok) return res;
      const err = new Error((label || '资源') + '请求失败（HTTP ' + res.status + '）');
      if (res.status === 404) { err.permanent = true; throw err; }
      if (res.status === 429 || res.status >= 500) {
        lastErr = err;
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw err;
    } catch (err) {
      lastErr = err;
      if (err && err.permanent) throw err;
      if (attempt < 2) await sleep(1200 * (attempt + 1));
    }
  }
  throw lastErr || new Error((label || '资源') + '请求失败');
}
async function resolveSteamProfile(steamUrl, playerName) {
  const parsed = parseSteamInput(steamUrl);
  const xmlUrl = parsed.type === 'profile'
    ? 'https://steamcommunity.com/profiles/' + parsed.value + '/?xml=1'
    : 'https://steamcommunity.com/id/' + encodeURIComponent(parsed.value) + '/?xml=1';
  let xml;
  try {
    const res = await fetchWithRetry(xmlUrl, {}, '选手「' + playerName + '」的 Steam 资料');
    xml = await res.text();
  } catch (err) {
    throw new Error('选手「' + playerName + '」的 Steam 资料获取失败：' + err.message + '。请确认主页链接正确且可公开访问。');
  }
  const idMatch = xml.match(/<steamID64>\s*(\d{17})\s*<\/steamID64>/i);
  const avatarMatch = xml.match(/<avatarFull>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/avatarFull>/i)
    || xml.match(/<avatarFull>\s*([^<]+?)\s*<\/avatarFull>/i);
  if (!idMatch || !avatarMatch) {
    const errText = ((xml.match(/<error>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/error>/i) || [])[1] || '').replace(/[.。]+$/, '');
    throw new Error('选手「' + playerName + '」的 Steam 资料无法解析' + (errText ? '：' + errText : '') + '。请确认 Steam 主页存在、链接格式正确且资料公开。');
  }
  return { steamId: idMatch[1], avatarUrl: avatarMatch[1].trim() };
}
async function downloadImage(url, label) {
  let res;
  try {
    res = await fetchWithRetry(url, {}, label);
  } catch (err) {
    throw new Error(label + '下载失败：' + err.message);
  }
  const contentType = String(res.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.startsWith('image/')) {
    throw new Error(label + '下载失败：返回的内容不是图片（' + contentType + '）');
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (!buffer.length) throw new Error(label + '下载失败：图片内容为空');
  if (buffer.length > 5 * 1024 * 1024) throw new Error(label + '下载失败：图片超过 5MB 限制');
  let ext = 'jpg';
  if (contentType.indexOf('png') !== -1) ext = 'png';
  else if (contentType.indexOf('webp') !== -1) ext = 'webp';
  else if (contentType.indexOf('gif') !== -1) ext = 'gif';
  else if (contentType.indexOf('jpeg') !== -1 || contentType.indexOf('jpg') !== -1) ext = 'jpg';
  else {
    try {
      const p = new URL(url).pathname.toLowerCase();
      if (p.endsWith('.png')) ext = 'png';
      else if (p.endsWith('.webp')) ext = 'webp';
      else if (p.endsWith('.gif')) ext = 'gif';
    } catch (e) {}
  }
  return { buffer: buffer, ext: ext };
}
function quote(value) {
  return JSON.stringify(String(value));
}
function renderRosterYaml(active, alumni) {
  const lines = [
    '# 现役社团选手名册（可通过 /roster-admin/ 可视化管理，也可以直接编辑本文件）',
    '# 说明：rank 为自定义段位文字；rank_key 仅用于徽章配色；avatar 为站点内头像路径。',
    ''
  ];
  function pushSection(key, list) {
    if (!list.length) { lines.push(key + ': []'); lines.push(''); return; }
    lines.push(key + ':');
    for (const p of list) {
      lines.push('  - name: ' + quote(p.name));
      lines.push('    rank: ' + quote(p.rank));
      lines.push('    rank_key: ' + quote(p.rank_key));
      lines.push('    avatar: ' + quote(p.avatar));
      if (p.role) lines.push('    role: ' + quote(p.role));
      if (p.president) lines.push('    president: true');
      if (p.steam_url) lines.push('    steam_url: ' + quote(p.steam_url));
      if (p.steam_id) lines.push('    steam_id: ' + quote(p.steam_id));
    }
    lines.push('');
  }
  pushSection('active', active);
  pushSection('alumni', alumni);
  return lines.join('\n');
}
function cleanupUnusedAvatars(active, alumni) {
  const avatarDir = path.join(ROOT, 'img', 'avatars');
  if (!fs.existsSync(avatarDir)) return;
  const used = new Set();
  for (const p of active.concat(alumni)) {
    if (p.avatar && p.avatar.indexOf('/img/avatars/') === 0) used.add(path.basename(p.avatar));
  }
  for (const file of fs.readdirSync(avatarDir)) {
    if (!used.has(file)) {
      fs.rmSync(path.join(avatarDir, file), { force: true });
      console.log('  - 清理未使用头像：' + file);
    }
  }
}

async function main() {
  let payload;
  try {
    payload = JSON.parse(process.env.ROSTER_PAYLOAD || '');
  } catch (e) {
    fail('ROSTER_PAYLOAD 不是有效的 JSON');
  }
  if (!payload || !payload.roster || !Array.isArray(payload.roster.active) || !Array.isArray(payload.roster.alumni)) {
    fail('payload.roster 必须包含 active 与 alumni 两个数组');
  }
  const rosterPath = path.join(ROOT, '_data', 'roster.yml');
  const before = fs.existsSync(rosterPath) ? fs.readFileSync(rosterPath) : Buffer.alloc(0);
  if (payload.base_sha) {
    const actualSha = gitBlobSha(before);
    if (actualSha !== payload.base_sha) {
      fail('名册文件已被其他提交更新（base_sha 不匹配）。请刷新 /roster-admin/ 页面后重新编辑并保存。');
    }
  }

  const avatarDir = path.join(ROOT, 'img', 'avatars');
  fs.mkdirSync(avatarDir, { recursive: true });

  async function processSection(list, sectionName) {
    const out = [];
    const sectionLabel = sectionName === 'active' ? '现役选手' : '转会选手';
    for (const raw of list) {
      const p = raw || {};
      const name = String(p.name || '').trim();
      const rank = String(p.rank || '').trim();
      if (!name) fail(sectionLabel + ' 中存在未填写名字的选手');
      if (!rank) fail('选手「' + name + '」缺少段位');
      if (name.length > 40) fail('选手名字过长：' + name.slice(0, 20));
      if (rank.length > 30) fail('选手「' + name + '」的段位过长');
      const role = sectionName === 'active' ? String(p.role || '').trim().slice(0, 20) : '';
      let steamUrl = String(p.steam_url || '').trim();
      if (steamUrl && !/^https?:\/\//i.test(steamUrl)) steamUrl = 'https://' + steamUrl;
      if (steamUrl.length > 300) fail('选手「' + name + '」的 Steam 链接过长');
      const avatarRemote = String(p.avatar_remote || '').trim();
      let avatar = String(p.avatar || '').trim();
      let steamId = String(p.steam_id || '').trim();
      const refresh = !!p.refresh_avatar;
      let fetched = false;

      if (!avatar || refresh) {
        if (avatarRemote) {
          if (!/^https?:\/\//i.test(avatarRemote)) fail('选手「' + name + '」的头像图片直链格式不正确');
          const img = await downloadImage(avatarRemote, '选手「' + name + '」的头像');
          const fileName = 'custom_' + crypto.createHash('sha1').update(avatarRemote).digest('hex').slice(0, 12) + '.' + img.ext;
          fs.writeFileSync(path.join(avatarDir, fileName), img.buffer);
          avatar = '/img/avatars/' + fileName;
          fetched = true;
        } else if (steamUrl) {
          const info = await resolveSteamProfile(steamUrl, name);
          steamId = info.steamId;
          const img = await downloadImage(info.avatarUrl, '选手「' + name + '」的 Steam 头像');
          const fileName = 'steam_' + info.steamId + '.' + img.ext;
          fs.writeFileSync(path.join(avatarDir, fileName), img.buffer);
          avatar = '/img/avatars/' + fileName;
          fetched = true;
        } else if (!avatar) {
          fail('选手「' + name + '」缺少头像：请填写 Steam 主页链接或头像图片直链。');
        }
      }
      if (!avatar) fail('选手「' + name + '」缺少头像路径');

      const clean = {
        name: name,
        rank: rank,
        rank_key: normalizeRankKey(p.rank_key, rank),
        avatar: avatar
      };
      if (role) clean.role = role;
      if (sectionName === 'active' && p.president) clean.president = true;
      if (steamUrl) clean.steam_url = steamUrl;
      if (steamId) clean.steam_id = steamId;
      out.push(clean);
      console.log('  + ' + name + ' [' + rank + '] → ' + avatar + (fetched ? '（已自动获取头像）' : ''));
    }
    if (sectionName === 'active') {
      let seenPresident = false;
      for (const item of out) {
        if (!item.president) continue;
        if (seenPresident) delete item.president;
        else seenPresident = true;
      }
    }
    return out;
  }

  console.log('→ 正在处理选手名册…');
  const active = await processSection(payload.roster.active, 'active');
  const alumni = await processSection(payload.roster.alumni, 'alumni');
  cleanupUnusedAvatars(active, alumni);

  fs.mkdirSync(path.dirname(rosterPath), { recursive: true });
  fs.writeFileSync(rosterPath, renderRosterYaml(active, alumni), 'utf8');
  console.log('✓ 已写入 _data/roster.yml（现役 ' + active.length + ' 人，转会 ' + alumni.length + ' 人）');

  if (DRY_RUN) {
    console.log('（DRY RUN：跳过 git commit / push）');
    return;
  }

  const summary = String(process.env.ROSTER_SUMMARY || '更新选手名册').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || '更新选手名册';
  const commitMessage = 'chore(roster): ' + summary;
  execFileSync('git', ['config', 'user.name', 'github-actions[bot]'], { cwd: ROOT, stdio: 'inherit' });
  execFileSync('git', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], { cwd: ROOT, stdio: 'inherit' });
  execFileSync('git', ['add', '-A', '_data/roster.yml', 'img/avatars'], { cwd: ROOT, stdio: 'inherit' });
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' });
  if (!status.trim()) {
    console.log('没有实际变更需要提交。');
    return;
  }
  execFileSync('git', ['commit', '-m', commitMessage], { cwd: ROOT, stdio: 'inherit' });
  execFileSync('git', ['push', 'origin', 'HEAD:main'], { cwd: ROOT, stdio: 'inherit' });
  console.log('✓ 已提交并推送：' + commitMessage);
}

main().catch(function (err) {
  fail(err && err.message ? err.message : String(err));
});

/**
 * DSH Sims 4 reader: read-only tools over local The Sims 4 save files.
 *
 * The parsing is done by a bundled Python helper (py/read_sims.py) that
 * vendors the MIT-licensed sims4mcp parser and a pure-Python protobuf
 * runtime, so it runs on DSH's bundled Python without any installation.
 *
 * Nothing here writes files or talks to the network.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineTool } from '@deepseek-ai/dsh-tools';

export const name = 'sims4-reader';
export const inject = ['tools'];

const HERE = dirname(fileURLToPath(import.meta.url));
const HELPER = join(HERE, 'py', 'read_sims.py');

const AGE_LABELS = {
  baby: '婴儿',
  infant: '幼儿',
  toddler: '幼儿',
  child: '儿童',
  teen: '青少年',
  young_adult: '青年',
  adult: '成年',
  elder: '老年',
};

const GENDER_LABELS = { male: '男', female: '女' };

function ageLabel(age) {
  return AGE_LABELS[age] ?? age ?? '未知';
}

function genderLabel(gender) {
  return GENDER_LABELS[gender] ?? gender ?? '未知';
}

function fmtMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '未知';
  return `§${n.toLocaleString('en-US')}`;
}

function fmtTime(seconds) {
  try {
    const d = new Date(seconds * 1000);
    const pad = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '?';
  }
}

function pythonCandidates() {
  const list = [];
  if (process.env.DSH_SIMS4_PYTHON) list.push(process.env.DSH_SIMS4_PYTHON);
  const homes = [process.env.DSH_HOME, join(homedir(), '.dsh')].filter(Boolean);
  for (const home of homes) {
    list.push(join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'));
  }
  list.push('python', 'python3');
  return [...new Set(list)];
}

function spawnHelper(python, args, signal) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(python, ['-X', 'utf8', HELPER, ...args], {
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
        cwd: join(HERE, 'py'),
        windowsHide: true,
      });
    } catch (error) {
      reject(Object.assign(error, { stage: 'spawn' }));
      return;
    }
    let stdout = '';
    let stderr = '';
    const cleanup = () => signal?.removeEventListener?.('abort', onAbort);
    const onAbort = () => {
      try { child.kill(); } catch { /* ignore */ }
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', (error) => {
      cleanup();
      reject(Object.assign(error, { stage: 'spawn' }));
    });
    child.on('close', (code) => {
      cleanup();
      if (code === 0) {
        try {
          resolve(JSON.parse(stdout));
        } catch (error) {
          reject(new Error(`存档读取器返回了无法解析的内容：${String(stdout).slice(0, 200)}`));
        }
      } else {
        reject(new Error((stderr || stdout || `退出码 ${code}`).trim().slice(0, 1000)));
      }
    });
  });
}

async function runHelper(args, signal) {
  let lastError = null;
  for (const candidate of pythonCandidates()) {
    if ((candidate.includes('/') || candidate.includes('\\')) && !existsSync(candidate)) continue;
    try {
      return await spawnHelper(candidate, args, signal);
    } catch (error) {
      lastError = error;
      if (error?.code === 'ENOENT' || error?.code === 'EACCES') continue;
      throw new Error(String(error?.message ?? error));
    }
  }
  throw new Error(`找不到可用的 Python 解释器（${lastError?.message ?? '未找到'}）`);
}

function failText(error) {
  return `读取模拟人生4存档失败：${String(error?.message ?? error)}`;
}

function renderSaves(data) {
  const saves = Array.isArray(data?.saves) ? data.saves : [];
  if (!saves.length) return '没有找到模拟人生4存档。';
  const lines = [`模拟人生4 存档（共 ${saves.length} 个，最新在前）：`];
  for (const save of saves) {
    const size = (Number(save.size) / 1048576).toFixed(2);
    lines.push(`- ${save.name} · ${size} MB · 修改于 ${fmtTime(save.mtime)}`);
    lines.push(`  路径：${save.path}`);
  }
  return lines.join('\n');
}

function renderOverview(data) {
  const save = data?.save ?? {};
  const households = Array.isArray(data?.households) ? data.households : [];
  const lines = [];
  lines.push(`存档：${save.name ?? '?'}${save.slot ? `（槽位「${save.slot}」）` : ''}`);
  lines.push(`家庭数：${households.length}`);
  for (const hh of households) {
    const star = hh.is_player ? ' ★玩家家庭' : '';
    const sims = Array.isArray(hh.sims) ? hh.sims : [];
    const names = sims.map((s) => `${s.name}（${ageLabel(s.age)}）`).join('、') || '（空）';
    lines.push(`- ${hh.name}${star} · ${fmtMoney(hh.funds)} · ${sims.length} 人：${names}`);
  }
  return lines.join('\n');
}

function renderSims(data) {
  const save = data?.save ?? {};
  const sims = Array.isArray(data?.sims) ? data.sims : [];
  if (!sims.length) return '没找到符合条件的小人。';
  const lines = [`存档：${save.name ?? '?'}${save.slot ? `（槽位「${save.slot}」）` : ''} · 共 ${sims.length} 人`];
  for (const sim of sims) {
    const career = sim.career
      ? `职业 ${sim.career.name}${sim.career.title ? `（${sim.career.title}）` : ''} ${sim.career.level} 级`
      : '无业';
    const dead = sim.is_death ? ' · 已故' : '';
    lines.push(`- [${sim.id}] ${sim.name} · ${genderLabel(sim.gender)} · ${ageLabel(sim.age)} · 家庭「${sim.household}」· ${career} · ${sim.trait_count} 特质 / ${sim.skill_count} 技能 / ${sim.relationship_count} 关系${dead}`);
  }
  return lines.join('\n');
}

function fmtRelationships(list) {
  if (!Array.isArray(list) || !list.length) return ['（无）'];
  const out = [];
  for (const r of list) {
    const bits = Array.isArray(r.bits) && r.bits.length ? ` [${r.bits.join('、')}]` : '';
    const extra = [];
    if (r.attraction) extra.push(`吸引 ${r.attraction}`);
    if (r.satisfaction) extra.push(`满意 ${r.satisfaction}`);
    if (Array.isArray(r.sentiments) && r.sentiments.length) extra.push(`情感 ${r.sentiments.join('、')}`);
    const more = extra.length ? ` · ${extra.join(' · ')}` : '';
    out.push(`  - ${r.sim_name}：好感 ${Number(r.friendship ?? 0) >= 0 ? '+' : ''}${Number(r.friendship ?? 0).toFixed(0)} / 浪漫 ${Number(r.romance ?? 0) >= 0 ? '+' : ''}${Number(r.romance ?? 0).toFixed(0)}${bits}${more}`);
  }
  return out;
}

function renderSimDetail(sim) {
  const lines = [];
  lines.push(`${sim.full_name ?? sim.first_name ?? '?'}（id ${sim.id}）`);
  if (sim.household) {
    lines.push(`家庭：「${sim.household.name}」${sim.household.is_player ? '（玩家家庭）' : ''}`);
  }
  lines.push(`年龄：${ageLabel(sim.age)} · 性别：${genderLabel(sim.gender)}${sim.mood ? ` · 心情：${sim.mood}` : ''}`);
  if (Array.isArray(sim.traits) && sim.traits.length) lines.push(`特质：${sim.traits.join('、')}`);
  if (Array.isArray(sim.likes) && sim.likes.length) lines.push(`喜欢：${sim.likes.join('、')}`);
  if (Array.isArray(sim.dislikes) && sim.dislikes.length) lines.push(`讨厌：${sim.dislikes.join('、')}`);
  if (Array.isArray(sim.turn_ons) && sim.turn_ons.length) lines.push(`心动点：${sim.turn_ons.join('、')}`);
  if (Array.isArray(sim.turn_offs) && sim.turn_offs.length) lines.push(`雷点：${sim.turn_offs.join('、')}`);
  if (sim.career) {
    const c = sim.career;
    lines.push(`职业：${c.name}${c.title ? `（${c.title}）` : ''} · ${c.level} 级`);
  }
  if (Array.isArray(sim.skills) && sim.skills.length) {
    const skills = sim.skills.map((s) => {
      const level = s.level != null ? `Lv${s.level}` : `${Number(s.points ?? 0).toFixed(0)} 点`;
      return `${s.name} ${level}`;
    });
    lines.push(`技能：${skills.join('、')}`);
  }
  if (Array.isArray(sim.moodlets) && sim.moodlets.length) {
    lines.push(`心情条：${sim.moodlets.map((m) => m.name).join('、')}`);
  }
  if (sim.money) lines.push(`个人资金：${fmtMoney(sim.money)}`);
  if (sim.is_death) lines.push(`状态：已故（${sim.death_type ?? '未知死因'}）`);
  else if (sim.death_type) lines.push(`状态：幽灵（${sim.death_type}）`);
  const rel = fmtRelationships(sim.relationships);
  lines.push('关系：');
  lines.push(...rel);
  return lines.join('\n');
}

function renderSimDetailReport(data) {
  const sims = Array.isArray(data?.sims) ? data.sims : [];
  if (!sims.length) return '没找到该模拟市民。';
  const lines = [`存档：${data.save?.name ?? '?'}${data.save?.slot ? `（槽位「${data.save.slot}」）` : ''}${data.names_index === false ? '｜名字索引未建立，特质/技能等显示为十六进制 ID' : ''}`];
  if (sims.length > 1) lines.push(`匹配到 ${sims.length} 个人，依次列出：`);
  sims.forEach((sim, index) => {
    if (sims.length > 1) lines.push('', `### ${index + 1}`);
    lines.push(renderSimDetail(sim));
  });
  return lines.join('\n');
}

function makeTool(n, toolName, description, parameters, handler) {
  return defineTool({
    name: toolName,
    description,
    parameters,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args, exec) {
      exec?.signal?.throwIfAborted?.();
      try {
        return await handler(args ?? {}, exec?.signal);
      } catch (error) {
        return failText(error);
      }
    },
  });
}

export function apply(ctx) {
  ctx.tools.register(makeTool(1, 'sims4_saves',
    '列出本机《模拟人生4》的存档文件（文件名、大小、修改时间），不需要参数。',
    {},
    async (_args, signal) => renderSaves(await runHelper(['saves'], signal)),
  ));

  ctx.tools.register(makeTool(2, 'sims4_households',
    '读取《模拟人生4》存档：列出所有家庭、家庭资金、是否玩家家庭，以及每个家庭的模拟市民。默认读最新存档。',
    {
      save: { type: 'string', description: '存档文件名/路径，省略则读最新存档' },
    },
    async (args, signal) => renderOverview(await runHelper(['overview', ...(args.save ? ['--save', String(args.save)] : [])], signal)),
  ));

  ctx.tools.register(makeTool(3, 'sims4_sims',
    '读取《模拟人生4》存档：列出模拟市民（姓名、年龄、性别、家庭、职业、特质/技能/关系数量）。可按家庭名筛选。',
    {
      save: { type: 'string', description: '存档文件名/路径，省略则读最新存档' },
      household: { type: 'string', description: '只看某个家庭（名称包含此文字），省略则全部' },
    },
    async (args, signal) => renderSims(await runHelper([
      'sims',
      ...(args.save ? ['--save', String(args.save)] : []),
      ...(args.household ? ['--household', String(args.household)] : []),
    ], signal)),
  ));

  ctx.tools.register(makeTool(4, 'sims4_sim',
    '读取《模拟人生4》存档里某个模拟市民的完整档案：年龄、性别、心情、特质、喜好、职业、技能、心情条、资金、关系（好感/浪漫/情感）等。可按名字的一部分查找。',
    {
      name: { type: 'string', required: true, description: '模拟市民名字（可只给一部分，如「小雪」）' },
      save: { type: 'string', description: '存档文件名/路径，省略则读最新存档' },
    },
    async (args, signal) => renderSimDetailReport(await runHelper([
      'sim', '--name', String(args.name ?? ''),
      ...(args.save ? ['--save', String(args.save)] : []),
    ], signal)),
  ));

  ctx.logger?.info?.('[sims4-reader] sims4_* 工具已注册（4 个）');
}

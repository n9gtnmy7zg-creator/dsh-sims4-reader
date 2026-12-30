#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Read The Sims 4 save files and print JSON on stdout.

This is a small CLI helper for the dsh-sims4-reader DSH plugin. It bundles a
copy of the MIT-licensed sims4mcp parser and the pure-Python protobuf runtime
so it runs on DSH's bundled Python without installing anything.

Commands:
  saves                       list save files
  overview [--save PATH]      households with their sims (brief)
  sims [--save PATH] [--household NAME]
                              all sims with brief info
  sim --name NAME [--save PATH]
                              full profile of every sim matching NAME
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict, is_dataclass
from enum import Enum
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from sims4mcp.parser import find_saves, load_save  # noqa: E402
from sims4mcp.gamedata import GameNames, default_names_path  # noqa: E402


def _names():
    path = default_names_path()
    if path.is_file():
        try:
            return GameNames.load(path)
        except Exception:
            return None
    return None


def _jsonable(value):
    if is_dataclass(value):
        return {k: _jsonable(v) for k, v in asdict(value).items()}
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, dict):
        return {str(k): _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_jsonable(v) for v in value]
    return value


def _resolve_save(save: str | None) -> Path:
    saves = find_saves()
    if not saves:
        raise SystemExit("没有找到模拟人生4存档（查找目录：文档\\Electronic Arts\\The Sims 4\\saves）")
    if save:
        p = Path(save)
        if p.is_file():
            return p
        for s in saves:
            if s.name == save or p.stem in s.name or p.name in s.name:
                return s
        raise SystemExit(f"没找到存档：{save}")
    return max(saves, key=lambda x: x.stat().st_mtime)


def _sim_brief(sim):
    return {
        "id": sim.id,
        "name": sim.full_name,
        "age": _jsonable(sim.age) if sim.age else None,
        "gender": _jsonable(sim.gender) if sim.gender else None,
        "mood": sim.mood,
        "household_id": sim.household_id,
        "is_death": sim.is_death,
    }


def _load(args):
    return load_save(_resolve_save(args.save), _names())


def cmd_saves(_args):
    out = []
    for s in find_saves():
        st = s.stat()
        out.append({
            "path": str(s),
            "name": s.name,
            "mtime": int(st.st_mtime),
            "size": st.st_size,
        })
    out.sort(key=lambda x: -x["mtime"])
    return {"saves": out}


def cmd_overview(args):
    sf = _load(args)
    return {
        "save": {
            "path": str(sf.path),
            "name": sf.name,
            "slot": sf.slot_name,
            "active_household_id": sf.active_household_id,
        },
        "households": [
            {
                "id": hh.id,
                "name": hh.name,
                "funds": hh.funds.simoleons if hh.funds else None,
                "is_player": hh.is_player,
                "sims": [_sim_brief(s) for s in hh.sims],
            }
            for hh in sf.households
        ],
    }


def cmd_sims(args):
    sf = _load(args)
    wanted = (args.household or "").strip().lower()
    sims = []
    for hh in sf.households:
        if wanted and wanted not in hh.name.lower():
            continue
        for s in hh.sims:
            d = _sim_brief(s)
            d["household"] = hh.name
            d["career"] = (
                {"name": s.career.name, "level": s.career.level, "title": s.career.title}
                if s.career else None
            )
            d["skill_count"] = len(s.skills)
            d["trait_count"] = len(s.traits)
            d["relationship_count"] = len(s.relationships)
            sims.append(d)
    return {"save": {"name": sf.name, "slot": sf.slot_name}, "sims": sims}


def cmd_sim(args):
    sf = _load(args)
    q = (args.name or "").strip().lower()
    if not q:
        raise SystemExit("需要 --name 指定模拟市民名字")
    matches = []
    for hh in sf.households:
        for s in hh.sims:
            if q in s.full_name.lower() or q == str(s.id):
                matches.append((hh, s))
    if not matches:
        raise SystemExit(f"没找到模拟市民：{args.name}")
    detail = []
    for hh, s in matches:
        d = _jsonable(s)
        d["household"] = {"id": hh.id, "name": hh.name, "is_player": hh.is_player}
        detail.append(d)
    return {
        "save": {"name": sf.name, "slot": sf.slot_name, "path": str(sf.path)},
        "names_index": bool(_names()),
        "matches": len(detail),
        "sims": detail,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(prog="read_sims.py")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("saves")
    p.set_defaults(func=cmd_saves)

    p = sub.add_parser("overview")
    p.add_argument("--save", default=None)
    p.set_defaults(func=cmd_overview)

    p = sub.add_parser("sims")
    p.add_argument("--save", default=None)
    p.add_argument("--household", default=None)
    p.set_defaults(func=cmd_sims)

    p = sub.add_parser("sim")
    p.add_argument("--name", required=True)
    p.add_argument("--save", default=None)
    p.set_defaults(func=cmd_sim)

    args = parser.parse_args(argv)
    result = args.func(args)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())

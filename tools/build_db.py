"""Build a compact Riftbound card DB for the browser engine.

Reads riftbound-api's cards.json + legality.json (data only) and writes cards.json:
  {"v": version, "cards": [...], "codes": {code: index}}
Each card: [name, type, super, domains, energy, power, might, tags, text, keywords, banned]
"""
import json, re, sys, html

SRC = sys.argv[1]
OUT = sys.argv[2]

cards = json.load(open(SRC + "/cards.json"))
leg = json.load(open(SRC + "/legality.json"))
ver = json.load(open(SRC + "/version.json"))

errata, banned = {}, set()
for e in leg.get("regions", {}).get("global", []):
    if e.get("errata"):
        errata[e["riftbound_id"]] = e["errata"]
    if e.get("banned"):
        banned.add(e["riftbound_id"])

VARIANT_SUFFIX = re.compile(r"\s*\([^()]*\)\s*$")

def norm_name(n):
    n = html.unescape(n)
    while True:
        m = VARIANT_SUFFIX.search(n)
        if not m:
            break
        n = n[: m.start()]
    n = n.split(" // ")[0]
    n = n.replace(" - ", ", ")
    return n.strip()

def code_of(rid):
    parts = rid.split("-")
    if len(parts) >= 3 and parts[-1].isdigit():
        parts = parts[:-1]
    s, num = parts[0], "-".join(parts[1:])
    num = num.upper().replace("A", "a").replace("B", "b") if False else num
    m = re.match(r"^(r|sp|t)?(\d+)([a-z*]?)$", num, re.I)
    if not m:
        return (s + "-" + num).upper()
    pre, digits, var = m.groups()
    pre = (pre or "").upper()
    return f"{s.upper()}-{pre}{digits}{var.lower()}"

SYM = [
    (r":rb_might:", "{M}"), (r":rb_exhaust:", "{T}"), (r":rb_rune_rainbow:", "{A}"),
    (r":rb_energy_(\d+):", r"{\1}"), (r":rb_rune_(\w+?):", lambda m: "{" + m.group(1)[0].upper() + m.group(1)[1:] + "}"),
]

def clean(t):
    if not t or t.strip() == "[NO TEXT]":
        return ""
    t = html.unescape(t)
    for a, b in SYM:
        t = re.sub(a, b, t)
    t = re.sub(r"\)(?=\S)", ") ", t)
    t = re.sub(r"\]\[", "] [", t)
    t = re.sub(r"([.!?])(?=[A-Z\[{])", r"\1 ", t)
    t = re.sub(r"\s+", " ", t).strip()
    return t

IMG_PRE = "https://cmsassets.rgpub.io/sanity/images/dsfx7636/game_data_live/"
def img_of(c):
    u = ((c.get("media") or {}).get("image_url") or "").split("?")[0]
    return u[len(IMG_PRE):] if u.startswith(IMG_PRE) else ""

TYPE = {"Unit": "U", "Spell": "S", "Gear": "G", "Legend": "L", "Battlefield": "B", "Rune": "R"}

base = {}      # key -> index
out = []
codes = {}
# Prefer non-variant printings first so the base text wins
order = sorted(cards, key=lambda c: (c["metadata"].get("alternate_art") or c["metadata"].get("overnumbered") or c["metadata"].get("signature"), c["riftbound_id"]))
for c in order:
    cl = c["classification"]
    t = TYPE.get(cl["type"])
    if not t:
        continue
    name = norm_name(c["name"])
    a = c["attributes"]
    key = (name.lower(), t)
    if t == "L":
        key = ("L", clean(c["text"]["plain"]), tuple(cl.get("domain") or []))
    code = code_of(c["riftbound_id"])
    if key not in base:
        raw = c["text"]["plain"] or ""
        kws = sorted(set(k for k in re.findall(r"\[([A-Za-z\- ]+?)(?: \d+)?\]", raw) if k not in ("Add",)))
        txt = clean(errata.get(c["riftbound_id"], raw))
        out.append([
            name if (t != "L" or ", " in name) else (c.get("tags") or [""])[-1] + ", " + name, t, cl.get("supertype") or "",
            [d for d in (cl.get("domain") or []) if d != "Colorless"],
            a.get("energy"), a.get("power"), a.get("might"),
            c.get("tags") or [], txt, kws,
            1 if c["riftbound_id"] in banned else 0,
            img_of(c),
        ])
        base[key] = len(out) - 1
    elif not out[base[key]][11]:
        # the first printing has no gallery image (judge and event promos): take the picture from another printing
        out[base[key]][11] = img_of(c)
    codes.setdefault(code, base[key])
    if code.endswith("*"):
        codes.setdefault(code[:-1] + "s", base[key])

# merge duplicates by (name, type)
first, remap, keep = {}, {}, []
for i, o in enumerate(out):
    k = (o[0].lower(), o[1])
    if k in first:
        remap[i] = first[k]
        if not keep[first[k]][11]:
            keep[first[k]][11] = o[11]
    else:
        first[k] = len(keep); remap[i] = len(keep); keep.append(o)
codes = {k: remap[v] for k, v in codes.items()}
out = keep
# equipment prints a might bonus that the source leaves out; tools/equip_bonus.json holds it (from the Riot gallery's
# mightBonus field, via the ArthurG-data/rbjson dataset), stored in the might slot of gear
import os
EB = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "equip_bonus.json")))
for o in out:
    if o[1] == "G" and o[0] in EB:
        o[6] = EB[o[0]]
json.dump({"v": ver.get("generated_at", "")[:10], "img": IMG_PRE, "cards": out, "codes": codes}, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
from collections import Counter
print(len(out), "unique cards,", len(codes), "codes", Counter(o[1] for o in out))

"""Data tambahan unit ATF: Dashboard USAK Kopra dan Dashboard Giro New CIF.

Dipanggil dari build_data.py. Ringkasan masuk ke cif.enc.json (kunci id 3, khusus peran ATF + Raja/Ratu);
daftar nasabah ditulis ke file terpisah (kopra_nsb.enc.json, giro_nsb.enc.json) supaya halaman awal tetap ringan.
"""
import os
import re
import shutil
import subprocess
import tempfile

AREA_BY_CODE = {"145": "AREA DENPASAR", "161": "AREA MATARAM", "175": "AREA KUTA", "181": "AREA KUPANG"}
BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Des"]


def log(*a):
    print("[build]", *a, flush=True)


# ------------------------------------------------------------------ membaca workbook (termasuk .xlsb yang ditolak calamine)
def _soffice():
    for c in ("soffice", "libreoffice"):
        p = shutil.which(c)
        if p:
            return p
    # runner GitHub Actions: pasang LibreOffice Calc bila belum ada (butuh sudo tanpa password)
    if shutil.which("apt-get") and shutil.which("sudo"):
        log("  memasang LibreOffice untuk konversi .xlsb (sekali, sekitar 1-2 menit)…")
        env = dict(os.environ, DEBIAN_FRONTEND="noninteractive")
        subprocess.run(["sudo", "-n", "apt-get", "update", "-qq"], capture_output=True, env=env, timeout=600)
        subprocess.run(["sudo", "-n", "apt-get", "install", "-y", "-qq", "--no-install-recommends", "libreoffice-calc-nogui"],
                       capture_output=True, env=env, timeout=900)
        for c in ("soffice", "libreoffice"):
            p = shutil.which(c)
            if p:
                return p
    return None


def open_wb(path):
    """Buka workbook dengan calamine. File .xlsb yang tidak terbaca dikonversi dulu ke .xlsx lewat LibreOffice."""
    from python_calamine import CalamineWorkbook
    try:
        return CalamineWorkbook.from_path(path)
    except Exception as e:
        first = e
    so = _soffice()
    if not so:
        raise RuntimeError(f"{os.path.basename(path)} tidak bisa dibaca ({first}). Simpan ulang file sebagai .xlsx lalu upload lagi.")
    out = tempfile.mkdtemp(prefix="xlsb-")
    src = os.path.join(out, "sumber" + os.path.splitext(path)[1].lower())
    shutil.copyfile(path, src)
    log(f"  {os.path.basename(path)}: format tidak terbaca langsung, dikonversi ke .xlsx…")
    p = subprocess.run([so, "--headless", "--norestore", "--convert-to", "xlsx", "--outdir", out, src],
                       capture_output=True, text=True, timeout=1500,
                       env=dict(os.environ, HOME=out))
    dst = os.path.join(out, "sumber.xlsx")
    if not os.path.exists(dst):
        raise RuntimeError(f"Konversi {os.path.basename(path)} gagal. Simpan ulang file sebagai .xlsx lalu upload lagi.")
    return CalamineWorkbook.from_path(dst)


def rows_of(wb, name):
    names = wb.sheet_names
    hit = next((n for n in names if n.strip().upper() == name.strip().upper()), None)
    if hit is None:
        hit = next((n for n in names if n.strip().upper().startswith(name.strip().upper())), None)
    if hit is None:
        return None
    return wb.get_sheet_by_name(hit).to_python()


def s(v):
    if v is None:
        return ""
    t = str(v).strip()
    return "" if t.lower() == "nan" else t


def n(v):
    try:
        f = float(v)
        return 0.0 if f != f else f
    except (TypeError, ValueError):
        return 0.0


def code(v):
    t = s(v)
    if re.fullmatch(r"\d+(\.0+)?", t):
        return str(int(float(t)))
    return t


def r4(x):
    return round(x, 4) if isinstance(x, float) else x


# ------------------------------------------------------------------ USAK KOPRA
KOPRA_M = [("ureg", "UREG"), ("new", "NEW UREG"), ("nonusak", "NON USAK"), ("nonelig", "NON USAK ELIGIBLE"),
           ("tot", "TOTAL USAK"), ("usak", "USAK"), ("ideal", "USAK IDEAL"), ("opt", "USAK OPTIMAL"),
           ("freq", "FREQ KOPRA"), ("gtv", "GTV KOPRA"), ("ebureg", "EB GIRO UREG"), ("uplift", "UPLIFT EB GIRO"),
           ("ebusak", "EB GIRO USAK"), ("casa", "EB CASA KOPRA")]
MON_RE = re.compile(r"^(?:(\d{1,2})\s+)?([A-Za-z]{3})'(\d{2})(\s*\(YtD\))?$", re.I)


def _norm(t):
    return re.sub(r"\s+", " ", s(t).replace("\n", " ")).upper()


def _metric(sub):
    u = _norm(sub)
    for k, lbl in KOPRA_M:
        if u == lbl or (lbl in ("FREQ KOPRA", "GTV KOPRA", "EB GIRO UREG", "EB GIRO USAK", "EB CASA KOPRA", "UPLIFT EB GIRO") and u.startswith(lbl)):
            return k
    return None


def build_kopra(path):
    log("Dashboard USAK Kopra:", os.path.basename(path))
    wb = open_wb(path)
    R = rows_of(wb, "SALES SEG.(Franscept)") or rows_of(wb, "SALES SEG")
    if not R:
        raise RuntimeError("Sheet 'SALES SEG.(Franscept)' tidak ditemukan di file USAK Kopra.")
    hr = next((i for i, r in enumerate(R[:20]) if any(_norm(x).startswith("SEGMENT/GROUP") for x in r)), None)
    if hr is None:
        raise RuntimeError("Header 'SEGMENT/GROUP/DEPARTMENT' tidak ditemukan di sheet SALES SEG.")
    L = next(j for j, x in enumerate(R[hr]) if _norm(x).startswith("SEGMENT/GROUP"))
    posisi = ""
    for r in R[:hr]:
        for x in r:
            m = re.search(r"Posisi\s+(.+?)(\s*\(YtD\))?$", s(x), re.I)
            if m:
                posisi = m.group(1).strip()
    top, sub = R[hr], R[hr + 1]
    # kelompok kolom: label di baris header (bulan / Target / Komitmen / Growth / Delta), sub-label di baris berikutnya
    groups, cur = [], None
    for j in range(L + 1, max(len(top), len(sub))):
        t = s(top[j]) if j < len(top) else ""
        if t:
            cur = {"label": t, "cols": []}
            groups.append(cur)
        if cur is not None:
            cur["cols"].append((j, s(sub[j]) if j < len(sub) else ""))
    months, latest = [], None
    for g in groups:
        m = MON_RE.match(g["label"])
        if m and m.group(4):
            lbl = f"{m.group(2).title()}'{m.group(3)}"
            g["mon"] = lbl
            g["day"] = m.group(1) or ""
            if m.group(1):
                latest = g
            else:
                months.append(g)
    if latest is None and months:
        latest = months.pop()
    if latest is None:
        raise RuntimeError("Blok bulan '(YtD)' tidak ditemukan di sheet SALES SEG.")
    lat_mon = latest["mon"]
    if not posisi:
        posisi = f"{latest['day']} {lat_mon}".strip()
    mcols = {k: None for k, _ in KOPRA_M}
    for j, sb in latest["cols"]:
        k = _metric(sb)
        if k and mcols[k] is None:
            mcols[k] = j
    after = groups[groups.index(latest) + 1:]

    def find(lbl_pred, sub_pred):
        for g in after:
            if lbl_pred(_norm(g["label"])):
                for j, sb in g["cols"]:
                    if sub_pred(_norm(sb)):
                        return j
        return None
    MU = lat_mon.upper()
    c_tg = find(lambda l: l == "TARGET", lambda u: re.fullmatch(rf"(T )?USAK {re.escape(MU)}", u) is not None)
    c_gap = find(lambda l: l == "TARGET", lambda u: u == "GAP")
    c_tw = find(lambda l: l == "TARGET", lambda u: re.fullmatch(rf"USAK W\d {re.escape(MU)}", u) is not None)
    c_tw_lbl = None
    for g in after:
        if _norm(g["label"]) == "TARGET":
            for j, sb in g["cols"]:
                if j == c_tw:
                    c_tw_lbl = s(sb).replace("USAK ", "")
    c_km = find(lambda l: l == "KOMITMEN", lambda u: u == f"USAK {MU}")
    c_gr = find(lambda l: l == "GROWTH", lambda u: u.startswith("USAK"))
    dl = next((g for g in after if _norm(g["label"]).startswith("DELTA")), None)
    c_delta = []
    if dl:
        for j, sb in dl["cols"]:
            if s(sb):
                c_delta.append((s(sb), j))
    # target & komitmen bulanan (kelompok terakhir yang berisi banyak bulan)
    def series(label):
        best = None
        for g in groups:
            if _norm(g["label"]) == label:
                cols = [(re.sub(r"^USAK\s+", "", s(sb)), j) for j, sb in g["cols"] if re.fullmatch(r"USAK [A-Za-z]{3}'\d{2}", s(sb))]
                if len(cols) > 3 and (best is None or len(cols) > len(best)):
                    best = cols
        return best or []
    t_ser, k_ser = series("TARGET"), series("KOMITMEN")
    bb = next((g for g in after if _norm(g["label"]).startswith("SISA BAHAN BAKU")), None)
    c_bb = [(s(sb).title(), j) for j, sb in bb["cols"] if s(sb)] if bb else []
    mon_lbls = [g["mon"] for g in months]
    tr_cols = []
    for g in months:
        d = {}
        for j, sb in g["cols"]:
            k = _metric(sb)
            if k in ("ureg", "tot", "usak", "nonusak") and k not in d:
                d[k] = j
        tr_cols.append(d)

    rows, parent = [], ""
    for r in R[hr + 2:]:
        lbl = s(r[L]) if L < len(r) else ""
        if not lbl:
            continue
        if lbl.upper().startswith("BERIKUT") or len(lbl) > 60:
            break
        kd = code(r[L - 2]) if L >= 2 else ""
        sales = s(r[L - 1]) if L >= 1 else ""
        grp = s(r[0])
        if re.fullmatch(r"\d{5}", kd):
            typ = "cab"
        elif lbl.upper().startswith("AREA "):
            typ, parent = "area", lbl
        elif "REGION XI" in lbl.upper() or lbl.upper().startswith("TB SVI"):
            typ, parent = "region", ""
        elif lbl.upper() in ("DEBITUR", "GROUP DEBITUR", "NON DEBITUR"):
            typ = "sub"
        else:
            typ, parent = "seg", lbl
        if typ == "sub" and parent:
            name = f"{parent} - {lbl.title()}"
        else:
            name = lbl
        g = lambda j: n(r[j]) if j is not None and j < len(r) else 0.0
        row = dict(n=name, t=typ, k=kd if typ == "cab" else "", s=sales if typ == "cab" else "", g=grp,
                   a=AREA_BY_CODE.get(kd[:3], "") if typ == "cab" else (lbl.upper() if typ == "area" else ""),
                   L=[r4(g(mcols[k])) for k, _ in KOPRA_M],
                   tg=r4(g(c_tg)), tw=r4(g(c_tw)), km=r4(g(c_km)), gr=r4(g(c_gr)), gap=r4(g(c_gap)),
                   bb=[r4(g(j)) for _, j in c_bb],
                   dl=[r4(g(j)) for _, j in c_delta],
                   tr=[[r4(g(d.get("tot"))), r4(g(d.get("ureg")))] for d in tr_cols],
                   tt=[r4(g(j)) for _, j in t_ser], tk=[r4(g(j)) for _, j in k_ser])
        rows.append(row)
    if not any(x["t"] == "cab" for x in rows):
        raise RuntimeError("Sheet SALES SEG tidak berisi baris cabang (kode cabang 5 digit).")
    # RKAP Region 11 (sheet TARGET)
    rkap = None
    T = rows_of(wb, "TARGET")
    if T:
        hdr = None
        for i, r in enumerate(T):
            cells = [s(x) for x in r]
            if any(c.upper() == "REGION" for c in cells[:3]) and any(c.startswith("Target RKAP") for c in cells):
                hdr = (i, cells)
            if hdr and i > hdr[0] and cells[1].strip().upper() == "REGION 11":
                hc = hdr[1]
                cu = [j for j, c in enumerate(hc) if c.startswith("Target RKAP")]
                half = len(cu) // 2
                rkap = dict(m=[hc[j].replace("Target RKAP ", "") for j in cu[:half]],
                            ureg=[n(r[j]) for j in cu[:half]], usak=[n(r[j]) for j in cu[half:]])
                break
    # daftar nasabah
    nsb = build_kopra_nsb(wb)
    reg = next((x for x in rows if x["t"] == "region"), None)
    log(f"  {sum(1 for x in rows if x['t']=='cab')} cabang, UREG {int(reg['L'][0]) if reg else '-'}, "
        f"Total USAK {int(reg['L'][4]) if reg else '-'}, posisi {posisi}; {len(nsb['r'])} nasabah")
    return dict(posisi=posisi, mon=lat_mon, metrics=[k for k, _ in KOPRA_M], months=mon_lbls,
                tw=c_tw_lbl or "", delta=[d for d, _ in c_delta], bb=[x for x, _ in c_bb], tm=[m for m, _ in t_ser], km=[m for m, _ in k_ser],
                rows=rows, rkap=rkap, file=os.path.basename(path)), nsb


def build_kopra_nsb(wb):
    R = rows_of(wb, "DB KOPRA")
    if not R:
        return dict(c=[], r=[])
    hr = next(i for i, r in enumerate(R[:10]) if "CIF" in [s(x).upper() for x in r] and "NAMA NASABAH" in [s(x).upper() for x in r])
    H = [s(x) for x in R[hr]]
    U = [h.upper() for h in H]
    ix = lambda name: U.index(name) if name in U else None
    last = lambda pat: max([j for j, h in enumerate(H) if re.match(pat, h, re.I)] or [None], key=lambda v: -1 if v is None else v)
    c = dict(cif=ix("CIF"), nm=ix("NAMA NASABAH"), sales=ix("SALES FRANSCEPT"), reg=ix("REGION ADJST"), kc=ix("KOCAB"),
             seg=ix("DETAIL SEGMEN"), deb=ix("DEBITUR EDA"), sec=ix("SECTOR"),
             tier=last(r"^\s*Tier [A-Za-z]{3}'\d{2}$"), fix=last(r"^Fixxxx [A-Za-z]{3}'\d{2}$"), opt=last(r"^USAK OPTIMAL [A-Za-z]{3}'\d{2}$"),
             core=last(r"^Usak Core [A-Za-z]{3}'\d{2}$"), elig=last(r"^NON USAK Elig"), frm=last(r"^[A-Za-z]{3}'\d{2} Freq$"),
             fry=last(r"^[A-Za-z]{3}'\d{2} Freq \(YtD\)$"), gty=last(r"^[A-Za-z]{3}'\d{2} GTV \(YtD\)$"),
             cbal=last(r"^CBAL \("), avg=last(r"^AvgBal \("), pip=last(r"^STATUS PIPELINE"))
    lbl = lambda k: H[c[k]] if c.get(k) is not None else ""
    out = []
    for r in R[hr + 1:]:
        g = lambda k: r[c[k]] if c.get(k) is not None and c[k] < len(r) else None
        cif = code(g("cif"))
        if not cif:
            continue
        if c["reg"] is not None and not s(g("reg")).upper().startswith("REGION XI"):
            continue
        out.append([cif, s(g("nm")), s(g("sales")), code(g("kc")), s(g("seg")), s(g("deb")), s(g("sec")),
                    s(g("tier")), s(g("fix")), s(g("opt")), s(g("core")), s(g("elig")),
                    int(n(g("frm"))), int(n(g("fry"))), round(n(g("gty"))), round(n(g("cbal"))), round(n(g("avg"))), s(g("pip"))])
    cols = ["cif", "nm", "sales", "kc", "seg", "deb", "sec", "tier", "fix", "opt", "core", "elig", "frm", "fry", "gty", "cbal", "avg", "pip"]
    return dict(c=cols, l=dict(tier=lbl("tier").strip(), frm=lbl("frm"), fry=lbl("fry"), gty=lbl("gty"), cbal=lbl("cbal"), avg=lbl("avg")), r=out)


# ------------------------------------------------------------------ GIRO NEW CIF
def _mi(periode):
    m = re.match(r"^(\d{2})\.", s(periode))
    return int(m.group(1)) if m else 0


def build_giro(path):
    log("Dashboard Giro New CIF:", os.path.basename(path))
    wb = open_wb(path)
    K = rows_of(wb, "Kertas Kerja")
    if not K:
        raise RuntimeError("Sheet 'Kertas Kerja' tidak ditemukan di file Giro New CIF.")
    H = [s(x) for x in K[0]]
    U = [h.upper() for h in H]
    ix = lambda name: U.index(name) if name in U else None
    last = lambda pat: max([j for j, h in enumerate(H) if re.match(pat, h, re.I)] or [None], key=lambda v: -1 if v is None else v)
    c = dict(cif=ix("NO_CIF"), per=ix("PERIODE"), nm=ix("NAMA_NASABAH"), f26=ix("FLAG_CIF_2026"), kc=ix("KODE_CABANG"),
             seg=ix("SEGMEN_2") if ix("SEGMEN_2") is not None else ix("SEGMEN"), sales=ix("NAMA_SALES"), deb=ix("FLAG_DEBITUR"),
             kop=ix("FLAG_KOPRA"), end=last(r"^ENDBAL_TOT_"), avg=last(r"^AVGBAL_TOT_"), tier=ix("TIER_USAK"),
             kopra=ix("KOPRA"), belum=ix("BELUM SETORAN"), ureg=ix("TAG UREG KOPRA"), s1=ix("SETORAN 1 JT"),
             elig=ix("ELIGIBLE CIF RACING"), st=ix("STATUS REKENING"))
    if c["cif"] is None or c["per"] is None or c["kc"] is None:
        raise RuntimeError("Kolom NO_CIF / PERIODE / KODE_CABANG tidak ditemukan di sheet Kertas Kerja.")
    lbl_end = H[c["end"]] if c["end"] is not None else ""
    posisi = re.sub(r"^ENDBAL_TOT_", "", lbl_end).title().replace("'", "'") if lbl_end else ""
    nsb, mi_max = [], 0
    for r in K[1:]:
        g = lambda k: r[c[k]] if c.get(k) is not None and c[k] < len(r) else None
        cif = code(g("cif"))
        if not cif or s(g("f26")).upper() != "NEW CIF":
            continue
        mi = _mi(g("per"))
        if not mi:
            continue
        mi_max = max(mi_max, mi)
        nsb.append([cif, s(g("nm")), mi, code(g("kc")), s(g("sales")), s(g("seg")), s(g("deb")), s(g("kop")),
                    s(g("kopra")), 1 if s(g("belum")).upper() == "BELUM SETORAN" else 0, s(g("ureg")), s(g("s1")),
                    1 if s(g("elig")).upper() == "ELIGIBLE" else 0, s(g("st")), round(n(g("end"))), round(n(g("avg"))), s(g("tier"))])
    if not nsb:
        raise RuntimeError("Sheet Kertas Kerja tidak berisi nasabah New CIF 2026 (kolom FLAG_CIF_2026).")
    # target per cabang (MTD per bulan) dan kelas
    tgt, kelas = {}, {}
    T = rows_of(wb, "NEW CIF (Lock Target Area)")
    if T:
        hr = next((i for i, r in enumerate(T[:6]) if s(r[3]).upper() == "CABANG" and re.match(r"\d{4}-\d{2}", s(r[4]))), None)
        if hr is not None:
            hc = [s(x) for x in T[hr]]
            mcols = [j for j, x in enumerate(hc) if re.match(r"\d{4}-\d{2}", x)][:12]
            kcol = next((j for j, x in enumerate([s(x) for x in T[hr - 1]] if hr else []) if x.upper().startswith("KLS")), None) \
                or next((j for j, x in enumerate(hc) if x.upper().startswith("KLS")), None)
            for r in T[hr + 1:]:
                kd = code(r[3]) if len(r) > 3 else ""
                if not re.fullmatch(r"\d{5}", kd):
                    continue
                tgt[kd] = [round(n(r[j]), 3) for j in mcols]
                if kcol is not None and kcol < len(r) and s(r[kcol]):
                    kelas[kd] = s(r[kcol])
    # kelas, nama cabang, BM & PIC wholesale (sheet PER KLS CABANG)
    info = {}
    P = rows_of(wb, "PER KLS CABANG")
    if P:
        for r in P:
            if len(r) > 5 and re.fullmatch(r"B\.\d", s(r[1])) and re.fullmatch(r"\d{5}", code(r[2])):
                kd = code(r[2])
                info[kd] = [s(r[3]), s(r[4]), s(r[5])]
                kelas.setdefault(kd, s(r[1]))
    # agregat per cabang dan per sales
    cab, sal = {}, {}
    for x in nsb:
        cif, nm, mi, kd, sales, seg, deb, kop, kopra, belum, ureg, s1, elig, st, end, avg, tier = x
        a = cab.setdefault(kd, dict(jm=[0] * 12, end=[0] * 12, elig=0, belum=0, nonureg=0, sales={}))
        a["jm"][mi - 1] += 1
        a["end"][mi - 1] += end
        if mi == mi_max:
            a["elig"] += elig
        a["belum"] += belum
        a["nonureg"] += 1 if ureg.upper() == "NON UREG" else 0
        a["sales"][sales] = a["sales"].get(sales, 0) + 1
        b = sal.setdefault(sales or "(tanpa sales)", dict(jm=[0] * 12, end=[0] * 12, elig=0))
        b["jm"][mi - 1] += 1
        b["end"][mi - 1] += end
        if mi == mi_max:
            b["elig"] += elig
    cab_rows = []
    for kd in sorted(set(cab) | set(tgt)):
        a = cab.get(kd, dict(jm=[0] * 12, end=[0] * 12, elig=0, belum=0, nonureg=0, sales={}))
        inf = info.get(kd, ["", "", ""])
        sales = max(a["sales"].items(), key=lambda t: t[1])[0] if a["sales"] else ""
        cab_rows.append([kd, inf[0], AREA_BY_CODE.get(kd[:3], ""), kelas.get(kd, ""), inf[1], inf[2], sales,
                         a["jm"], [round(v) for v in a["end"]], a["elig"], a["belum"], a["nonureg"], tgt.get(kd, [0] * 12)])
    sal_rows = [[k, v["jm"], [round(e) for e in v["end"]], v["elig"]] for k, v in sorted(sal.items())]
    # racing
    racing = []
    RC = next((n_ for n_ in wb.sheet_names if n_.upper().startswith("RACING")), None)
    if RC:
        for r in wb.get_sheet_by_name(RC).to_python():
            cells = [s(x) for x in r]
            if len(cells) > 2 and cells[1] and cells[1].lower() != "kategori":
                racing.append(cells[1:6])
    st_cnt = {}
    for x in nsb:
        st_cnt[x[13] or "-"] = st_cnt.get(x[13] or "-", 0) + 1
    log(f"  {len(nsb)} New CIF 2026 (MTD {sum(1 for x in nsb if x[2]==mi_max)}), {len(cab_rows)} cabang, posisi {posisi}")
    cols = ["cif", "nm", "mi", "kc", "sales", "seg", "deb", "kop", "kopra", "belum", "ureg", "s1", "elig", "st", "end", "avg", "tier"]
    yy = (re.search(r"'(\d{2})", posisi) or re.search(r"(\d{2})$", "26")).group(1)
    return (dict(posisi=posisi, mi=mi_max, months=[f"{b}'{yy}" for b in BLN], racing=racing, racing_title=RC or "",
                 cab=cab_rows, sales=sal_rows, status=st_cnt, file=os.path.basename(path)),
            dict(c=cols, r=nsb))

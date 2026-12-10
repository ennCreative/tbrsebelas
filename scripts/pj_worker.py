"""
Pekerja pengajuan Payment Link (dan EDC) (dijalankan tiap menit oleh scripts/pantau_upload.py di GitHub Actions).

1. Kirim email dokumen pengajuan ke MTI   (pengajuan.email_status = 'antri', diantrikan admin dari dashboard)
2. Baca balasan MTI di Gmail              (subjek berisi [PJ-....-....]; disimpan di tabel pengajuan_mti)
3. Hapus file dokumen dari storage         (pengajuan yang sudah punya MID; riwayat & nama file tetap)
4. Bersihkan file yatim di bucket pengajuan

Secret GitHub (Settings > Secrets and variables > Actions):
  GMAIL_APP_PASSWORD  App Password Gmail akun pengirim (Google Account > Security > 2-Step Verification > App passwords)
Opsional:
  GMAIL_USER          alamat pengirim, bawaan tbr.areadenpasar145@gmail.com
Repo publik: log hanya berisi ringkasan tanpa nama merchant atau alamat email.
"""
import datetime as dt, email, email.header, email.utils, imaplib, html, os, re, smtplib, ssl, time, urllib.parse
from email.message import EmailMessage

import proses_upload as P

GMAIL_USER = os.environ.get("GMAIL_USER", "").strip() or "tbr.areadenpasar145@gmail.com"
GMAIL_PW = re.sub(r"\s+", "", os.environ.get("GMAIL_APP_PASSWORD", ""))
MAX_PART = 18 * 1024 * 1024            # batas lampiran per email (Gmail 25 MB setelah encoding)
WITA = dt.timezone(dt.timedelta(hours=8))
LBL = {
    "rekomendasi": "Surat Rekomendasi Cabang", "formulir": "Formulir Aplikasi", "bds": "Capture BDS", "nib_sku": "NIB / SKU", "bapum": "Bapum", "ktp_pemilik": "KTP Pemilik",
    "foto_lokasi": "Foto Lokasi", "npwp": "NPWP Perusahaan", "nib": "NIB", "akta": "Akta Pendirian / Perubahan Terakhir",
    "sk": "SK Pendirian / Perubahan Terakhir", "fds_pg": "FDS Payment Gateway", "overseas": "Surat Pernyataan Overseas",
    "akta_pendirian": "Akta Pendirian", "sk_pendirian": "SK Pendirian", "akta_perubahan": "Akta Perubahan Terakhir",
    "sk_perubahan": "SK Perubahan Terakhir", "sertifikat": "Sertifikat Standar", "ktp_direktur": "KTP Direktur",
    "ktp_pengurus": "KTP Pengurus", "pricelist": "Pricelist (IDR / Rp)", "invoice": "Invoice (IDR / Rp)"}
URUT = ["rekomendasi", "formulir", "fds_pg", "overseas", "bds", "nib_sku", "bapum", "npwp", "nib", "akta", "sk", "akta_pendirian", "sk_pendirian",
        "akta_perubahan", "sk_perubahan", "sertifikat", "ktp_pemilik", "ktp_direktur", "ktp_pengurus", "foto_lokasi", "pricelist", "invoice"]
PG = {"doku": "Doku", "faspay": "Faspay", "reddot": "Reddot", "midtrans": "Midtrans"}
_last = {"imap": 0.0, "yatim": 0.0}


def kode(p):
    d = dt.datetime.fromisoformat(p["created_at"].replace("Z", "+00:00")).astimezone(WITA)
    return f"PJ-{d:%y%m}-{p['id']:04d}"


def produk(p):
    return "Payment Link" if p["produk"] == "plink" else "EDC " + {"perorangan": "Perorangan", "badan": "Badan Usaha"}.get(p.get("jenis") or "", "")


def log_pj(p, aksi, detail):
    try:
        P.call("POST", "/rest/v1/pengajuan_log", dict(pengajuan_id=p["id"], user_id=p["user_id"], nama="Sistem", peran="sistem",
                                                     aksi=aksi, detail=detail[:300]), headers={"Prefer": "return=minimal"})
    except Exception as e:
        print(f"log gagal: {str(e)[:80]}")


def upd(pid, **vals):
    P.call("PATCH", f"/rest/v1/pengajuan?id=eq.{pid}", vals, headers={"Prefer": "return=minimal"})


def addrs(s):
    return [a.strip() for a in re.split(r"[,;]", s or "") if a.strip()]


# ------------------------------------------------------------------ 1. kirim email
def isi_email(p, docs, bagian, total):
    pr = p.get("profiles") or {}
    baris = [("Kode pengajuan", kode(p)), ("Produk", produk(p)), ("Nama merchant", p["nama_merchant"]),
             ("No. rekening", p.get("no_rek")), ("Jenis usaha sesuai NIB", p.get("jenis_usaha")), ("Kode cabang", p.get("kode_cabang")),
             ("Payment Gateway", PG.get(p.get("pg") or "")),
             ("Izin usaha", {"ada": "Ada (NIB / SKU)", "tidak": "Tidak ada (Bapum)"}.get(p.get("izin") or "")),
             ("Diajukan oleh", f"{pr.get('nama') or '-'} (Outbranch{', ' + pr['unit_kerja'] if pr.get('unit_kerja') else ''})"),
             ("Tim Pengecekan", p.get("pemeriksa"))]
    baris = [(a, b) for a, b in baris if b]
    bag = f" (bagian {bagian} dari {total})" if total > 1 else ""
    teks = ["Yth. Tim MTI,", "", f"Bersama ini kami kirimkan dokumen pengajuan {produk(p)} yang sudah diperiksa Tim Pengecekan TBR Area Denpasar{bag}.", ""]
    teks += [f"{a}: {b}" for a, b in baris] + ["", "Dokumen terlampir:"]
    teks += [f"{i}. {n}" for i, n in enumerate([d["_nama"] for d in docs], 1)]
    teks += ["", "Mohon balas email ini tanpa mengubah subjek untuk konfirmasi atau keterangan bila ada kekurangan.", "",
             "Terima kasih,", "TBR Area Denpasar", "Dashboard Data R11"]
    tr = "".join(f"<tr><td style='padding:4px 12px 4px 0;color:#555'>{html.escape(a)}</td><td style='padding:4px 0'><b>{html.escape(str(b))}</b></td></tr>" for a, b in baris)
    li = "".join(f"<li>{html.escape(d['_nama'])}</li>" for d in docs)
    hb = (f"<div style='font-family:Arial,sans-serif;font-size:14px;color:#1b2330'><p>Yth. Tim MTI,</p>"
          f"<p>Bersama ini kami kirimkan dokumen pengajuan <b>{html.escape(produk(p))}</b> yang sudah diperiksa Tim Pengecekan TBR Area Denpasar{html.escape(bag)}.</p>"
          f"<table style='border-collapse:collapse'>{tr}</table><p style='margin-top:16px'><b>Dokumen terlampir</b></p><ol>{li}</ol>"
          f"<p>Mohon balas email ini <b>tanpa mengubah subjek</b> untuk konfirmasi atau keterangan bila ada kekurangan.</p>"
          f"<p>Terima kasih,<br>TBR Area Denpasar<br><span style='color:#777'>Dashboard Data R11</span></p></div>")
    return "\n".join(teks), hb


def kirim(p, setting):
    if not GMAIL_PW:
        raise RuntimeError("Password aplikasi Gmail belum dipasang. Admin perlu mengisi secret GMAIL_APP_PASSWORD di GitHub.")
    ke = addrs(setting.get("email_mti"))
    cc = addrs(setting.get("email_cc"))
    if not ke:
        raise RuntimeError("Alamat email MTI belum diatur di menu Pengajuan.")
    docs = [d for d in (p.get("pengajuan_dok") or []) if not d.get("dihapus_at")]
    if not docs:
        raise RuntimeError("Tidak ada file dokumen untuk dilampirkan.")
    docs.sort(key=lambda d: (URUT.index(d["kode"]) if d["kode"] in URUT else 99, d["urut"]))
    for i, d in enumerate(docs, 1):
        lbl = LBL.get(d["kode"], d["kode"]) + (f" {d['urut']}" if d["kode"] == "ktp_pengurus" else "")
        d["_nama"] = lbl
        d["_file"] = f"{i:02d}_" + re.sub(r"[^\w]+", "_", lbl).strip("_") + ".pdf"
        d["_isi"] = P.call("GET", "/storage/v1/object/pengajuan/" + "/".join(urllib.parse.quote(x) for x in d["path"].split("/")), raw=True)
    parts, cur, size = [], [], 0
    for d in docs:
        if cur and size + len(d["_isi"]) > MAX_PART:
            parts.append(cur); cur, size = [], 0
        cur.append(d); size += len(d["_isi"])
    parts.append(cur)
    subj = f"[{kode(p)}] Pengajuan {produk(p)} - {p['nama_merchant']}"
    ctx = ssl.create_default_context()
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ctx, timeout=120) as s:
        s.login(GMAIL_USER, GMAIL_PW)
        for n, part in enumerate(parts, 1):
            m = EmailMessage()
            m["From"] = email.utils.formataddr(("TBR Area Denpasar", GMAIL_USER))
            m["To"] = ", ".join(ke)
            if cc:
                m["Cc"] = ", ".join(cc)
            m["Subject"] = subj + (f" ({n}/{len(parts)})" if len(parts) > 1 else "")
            m["Message-ID"] = email.utils.make_msgid(idstring=kode(p), domain="tbr-r11.local")
            teks, hb = isi_email(p, part, n, len(parts))
            m.set_content(teks)
            m.add_alternative(hb, subtype="html")
            for d in part:
                m.add_attachment(d["_isi"], maintype="application", subtype="pdf", filename=d["_file"])
            s.send_message(m, to_addrs=ke + cc)
    return len(docs), len(parts), ", ".join(ke) + (f", cc {', '.join(cc)}" if cc else "")


def proses_email():
    antri = P.call("GET", "/rest/v1/pengajuan?email_status=eq.antri&select=*,pengajuan_dok(*),profiles(nama,unit_kerja)&order=updated_at.asc&limit=5") or []
    if not antri:
        return
    setting = (P.call("GET", "/rest/v1/pj_setting?id=eq.1&select=*") or [{}])[0]
    for p in antri:
        try:
            n, parts, ke = kirim(p, setting)
            vals = dict(email_status="terkirim", email_at=P.now(), email_pesan=f"{n} dokumen" + (f" dalam {parts} email" if parts > 1 else ""))
            if p["status"] < 5:
                vals["status"] = 5
            upd(p["id"], **vals)
            log_pj(p, "email terkirim", f"Dokumen ({n} file) dikirim ke {ke}")
            print(f"email pengajuan #{p['id']} terkirim ({n} lampiran)")
        except Exception as e:
            msg = str(e)
            if "Username and Password not accepted" in msg or "535" in msg:
                msg = "Login Gmail ditolak. Periksa secret GMAIL_APP_PASSWORD (harus App Password, bukan password biasa)."
            upd(p["id"], email_status="gagal", email_pesan=msg[:600])
            log_pj(p, "email gagal", msg[:300])
            print(f"email pengajuan #{p['id']} gagal")


# ------------------------------------------------------------------ 2. balasan MTI
POTONG = re.compile(r"^(On .+wrote:|Pada .+menulis:|-{2,}\s*Original Message|-{2,}\s*Pesan Asli|From:\s|Dari:\s|Sent from my|Dikirim dari)", re.I | re.M)


def teks_balasan(msg):
    plain, htm = None, None
    for part in msg.walk():
        if part.get_content_maintype() == "multipart" or part.get_filename():
            continue
        ct = part.get_content_type()
        try:
            t = part.get_payload(decode=True).decode(part.get_content_charset() or "utf-8", "replace")
        except Exception:
            continue
        if ct == "text/plain" and plain is None:
            plain = t
        elif ct == "text/html" and htm is None:
            htm = t
    if plain is None and htm:
        htm = re.sub(r"(?is)<(style|script).*?</\1>", "", htm)
        htm = re.sub(r"(?is)<blockquote.*", "", htm)
        htm = re.sub(r"(?i)<br\s*/?>|</p>|</div>", "\n", htm)
        plain = html.unescape(re.sub(r"<[^>]+>", "", htm))
    t = (plain or "").replace("\r", "")
    m = POTONG.search(t)
    if m:
        t = t[:m.start()]
    t = "\n".join(l for l in t.split("\n") if not l.lstrip().startswith(">"))
    t = re.sub(r"\n{3,}", "\n\n", t).strip()
    return t[:4000] or "(balasan tanpa teks)"


def proses_balasan():
    if not GMAIL_PW or time.time() - _last["imap"] < 180:
        return
    _last["imap"] = time.time()
    since = (dt.date.today() - dt.timedelta(days=45)).strftime("%d-%b-%Y")
    ada = P.call("GET", f"/rest/v1/pengajuan?email_at=gte.{(dt.date.today() - dt.timedelta(days=45)).isoformat()}&select=id,user_id,created_at") or []
    if not ada:
        return
    pj = {p["id"]: p for p in ada}
    seen = {r["msgid"] for r in (P.call("GET", f"/rest/v1/pengajuan_mti?at=gte.{(dt.date.today() - dt.timedelta(days=60)).isoformat()}&select=msgid") or [])}
    baru = 0
    im = imaplib.IMAP4_SSL("imap.gmail.com", 993)
    try:
        im.login(GMAIL_USER, GMAIL_PW)
        im.select("INBOX", readonly=True)
        typ, data = im.search(None, "SINCE", since, "SUBJECT", '"PJ-"')
        for num in (data[0].split() if data and data[0] else [])[-200:]:
            typ, h = im.fetch(num, "(BODY.PEEK[HEADER.FIELDS (MESSAGE-ID SUBJECT FROM)])")
            hm = email.message_from_bytes(h[0][1])
            mid = (hm.get("Message-ID") or "").strip()
            subj = str(email.header.make_header(email.header.decode_header(hm.get("Subject") or "")))
            frm = email.utils.parseaddr(str(email.header.make_header(email.header.decode_header(hm.get("From") or ""))))
            g = re.search(r"\[PJ-\d{4}-(\d{4,})\]", subj)
            if not mid or mid in seen or not g or frm[1].lower() == GMAIL_USER.lower():
                continue
            p = pj.get(int(g.group(1)))
            if not p:
                continue
            typ, b = im.fetch(num, "(BODY.PEEK[])")
            msg = email.message_from_bytes(b[0][1])
            try:
                at = email.utils.parsedate_to_datetime(msg.get("Date")).astimezone(dt.timezone.utc).isoformat()
            except Exception:
                at = P.now()
            dari = f"{frm[0]} <{frm[1]}>" if frm[0] else frm[1]
            P.call("POST", "/rest/v1/pengajuan_mti?on_conflict=msgid", dict(pengajuan_id=p["id"], msgid=mid, dari=dari[:200], subjek=subj[:300],
                                                                          isi=teks_balasan(msg), at=at),
                   headers={"Prefer": "return=minimal,resolution=ignore-duplicates"})
            log_pj(p, "balasan mti", f"Balasan dari {frm[1]}")
            seen.add(mid)
            baru += 1
    finally:
        try:
            im.logout()
        except Exception:
            pass
    if baru:
        print(f"{baru} balasan MTI baru disimpan")


# ------------------------------------------------------------------ 3 & 4. hapus file dokumen
def hapus_objek(names):
    for i in range(0, len(names), 100):
        P.call("DELETE", "/storage/v1/object/pengajuan", {"prefixes": names[i:i + 100]})


def proses_hapus():
    sel = P.call("GET", "/rest/v1/pengajuan?status=eq.6&dok_hapus_at=is.null&select=id,pengajuan_dok(path,dihapus_at)&limit=20") or []
    for p in sel:
        names = [d["path"] for d in p.get("pengajuan_dok") or [] if not d.get("dihapus_at")]
        if names:
            hapus_objek(names)
        P.call("POST", "/rest/v1/rpc/pj_tandai_dihapus", {"pid": p["id"]})
        print(f"file dokumen pengajuan #{p['id']} dihapus ({len(names)} file)")
    if time.time() - _last["yatim"] > 1800:
        _last["yatim"] = time.time()
        yatim = P.call("POST", "/rest/v1/rpc/pj_objek_yatim", {}) or []
        if yatim:
            hapus_objek(yatim)
            print(f"{len(yatim)} file yatim dibersihkan")


def tick():
    for f in (proses_email, proses_hapus, proses_balasan):
        try:
            f()
        except (Exception, SystemExit) as e:          # jangan hentikan pemantau upload
            print(f"{f.__name__} gagal: {type(e).__name__}: {str(e)[:150]}")


if __name__ == "__main__":
    tick()

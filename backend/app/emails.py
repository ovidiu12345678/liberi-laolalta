"""E-mailurile platformei: cod de confirmare, resetarea parolei, bun venit.

Fiecare mesaj are o variantă HTML (tabele + stiluri inline, ca să arate la fel în Gmail, Outlook și pe telefon)
și o variantă text pentru aplicațiile care nu afișează HTML.
"""
import os
import secrets
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import make_msgid
from html import escape

FOREST = "#1f3d33"
GREEN = "#1f5c46"
RED = "#b23a2e"
GOLD = "#c9962b"
LINEN = "#f4efe6"
PAPER = "#fffdf8"
INK = "#1d2b25"
MUTED = "#5f6b64"

def frontend_url(path: str = "") -> str:
    return os.getenv("FRONTEND_URL", "http://127.0.0.1:5173/").rstrip("/") + "/" + path.lstrip("/")

def _motif() -> str:
    # Bandă inspirată de cusăturile de pe ie: romburi roșii, verzi și aurii.
    colors = [RED, GREEN, GOLD, GREEN] * 6
    cells = "".join(f'<td width="10" height="10" style="background:{color};border-radius:2px;font-size:0;line-height:0;">&nbsp;</td><td width="8" style="font-size:0;">&nbsp;</td>' for color in colors)
    return f'<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto;"><tr>{cells}</tr></table>'

def _layout(preheader: str, title: str, body_html: str) -> str:
    return f"""<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>{escape(title)}</title>
</head>
<body style="margin:0;padding:0;background:{LINEN};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:{LINEN};">{escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:{LINEN};">
  <tr><td align="center" style="padding:32px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
      <tr><td align="center" style="background:{FOREST};border-radius:18px 18px 0 0;padding:28px 24px 22px;">
        <div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:#ffffff;letter-spacing:.3px;">
          <span style="display:inline-block;width:14px;height:14px;border:2px solid {GOLD};border-radius:50%;vertical-align:middle;"></span><span style="display:inline-block;width:14px;height:14px;border:2px solid #e8a39b;border-radius:50%;vertical-align:middle;margin-left:-6px;margin-right:10px;"></span>Liberi <em style="color:#f3dfb0;">laolaltă</em>
        </div>
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#c9d8cf;margin-top:6px;">O comunitate românească</div>
      </td></tr>
      <tr><td style="background:{PAPER};padding:16px 0 0;">{_motif()}</td></tr>
      <tr><td style="background:{PAPER};padding:24px 32px 8px;font-family:Arial,Helvetica,sans-serif;color:{INK};font-size:16px;line-height:1.6;">
        <h1 style="font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:26px;line-height:1.25;margin:0 0 14px;color:{FOREST};">{escape(title)}</h1>
        {body_html}
      </td></tr>
      <tr><td style="background:{PAPER};border-radius:0 0 18px 18px;padding:8px 32px 28px;">{_motif()}
        <p style="font-family:Georgia,'Times New Roman',serif;font-style:italic;text-align:center;color:{MUTED};font-size:15px;margin:14px 0 0;">„Împreună, liberi și în siguranță.”</p>
      </td></tr>
      <tr><td align="center" style="padding:18px 12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:{MUTED};">
        Ai primit acest mesaj pentru că adresa ta a fost folosită pe Liberi laolaltă.<br>Nu răspunde la acest e-mail; nimeni din echipă nu îți va cere vreodată parola.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>"""

def _button(url: str, label: str) -> str:
    return f"""<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;"><tr>
<td align="center" bgcolor="{GREEN}" style="border-radius:999px;">
<a href="{escape(url)}" style="display:inline-block;padding:14px 30px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">{escape(label)}</a>
</td></tr></table>"""

def _message(to: str, subject: str, text: str, html: str) -> EmailMessage:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = os.getenv("SMTP_FROM", "Liberi laolaltă <noreply@example.invalid>")
    message["To"] = to
    message["Message-ID"] = make_msgid(domain="liberi-laolalta.ro")
    message.set_content(text)
    message.add_alternative(html, subtype="html")
    return message

def verification_email(to: str, name: str, code: str) -> EmailMessage:
    # E-mailurile nu pot rula cod, deci nu există „copiază” adevărat. În schimb: butonul deschide aplicația
    # cu codul deja completat, iar codul e un singur șir (atingere lungă = copiere; Gmail oferă singur „Copiază codul”).
    url = frontend_url("#/confirmare?cod=" + code)
    body = f"""<p style="margin:0 0 12px;">Bună, {escape(name)}! Ne bucurăm că ți-ai făcut cont.</p>
<p style="margin:0 0 6px;">Apasă butonul ca să îți confirmi adresa — codul se completează singur:</p>
<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:22px auto 10px;"><tr>
<td align="center" bgcolor="{GREEN}" style="border-radius:999px;">
<a href="{escape(url)}" style="display:inline-block;padding:15px 34px;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">Confirmă contul</a>
</td></tr></table>
<p style="margin:22px 0 8px;text-align:center;color:{MUTED};font-size:14px;">sau scrie codul în aplicație:</p>
<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:0 auto 8px;"><tr>
<td style="background:{LINEN};border:1.5px dashed #c9b994;border-radius:14px;padding:14px 26px;">
<span style="font-family:'Courier New',Courier,monospace;font-size:36px;font-weight:bold;letter-spacing:8px;color:{FOREST};-webkit-user-select:all;user-select:all;">{code}</span>
</td></tr></table>
<p style="margin:0 0 12px;text-align:center;color:{MUTED};font-size:13px;">Pe telefon: ține apăsat pe cod ca să-l copiezi. Codul este valabil <strong>15 minute</strong>.</p>
<p style="margin:18px 0 10px;font-size:14px;color:{MUTED};">Nu ai creat tu acest cont? Ignoră mesajul — fără cod, contul nu poate fi folosit.</p>"""
    text = (f"Bună, {name}!\n\nCodul tău de confirmare pentru Liberi laolaltă este: {code}\n"
            f"Sau deschide linkul și codul se completează singur: {url}\n"
            "Este valabil 15 minute.\n\nDacă nu ai creat tu contul, ignoră acest mesaj.")
    return _message(to, f"{code} — codul tău pentru Liberi laolaltă", text, _layout(f"Codul tău de confirmare: {code}", "Confirmă adresa de e-mail", body))

def reset_email(to: str, name: str, token: str) -> EmailMessage:
    url = frontend_url("#/reset?token=" + token)
    body = f"""<p style="margin:0 0 12px;">Bună, {escape(name)}!</p>
<p style="margin:0 0 6px;">Am primit o cerere de schimbare a parolei pentru contul tău. Apasă butonul de mai jos și alege o parolă nouă:</p>
{_button(url, "Alege o parolă nouă")}
<p style="margin:0 0 12px;color:{MUTED};font-size:14px;">Linkul este valabil <strong>20 de minute</strong> și se poate folosi o singură dată. După schimbare, vei fi deconectat de pe toate dispozitivele.</p>
<p style="margin:0 0 12px;color:{MUTED};font-size:13px;">Dacă butonul nu merge, copiază adresa în browser:<br><a href="{escape(url)}" style="color:{GREEN};word-break:break-all;">{escape(url)}</a></p>
<p style="margin:18px 0 10px;font-size:14px;color:{MUTED};">Nu ai cerut tu schimbarea? Ignoră acest mesaj — parola rămâne aceeași.</p>"""
    text = (f"Bună, {name}!\n\nAi cerut schimbarea parolei pentru Liberi laolaltă. Deschide linkul de mai jos (valabil 20 de minute):\n{url}\n\n"
            "Dacă nu ai cerut tu schimbarea, ignoră acest mesaj.")
    return _message(to, "Schimbarea parolei — Liberi laolaltă", text, _layout("Alege o parolă nouă pentru contul tău.", "Schimbă-ți parola", body))

def welcome_email(to: str, name: str) -> EmailMessage:
    tips = [("👋", "Completează-ți profilul", "Pune o fotografie, o copertă și câteva cuvinte despre tine."),
            ("🤝", "Găsește-ți prietenii", "Caută-i după nume în secțiunea Prieteni."),
            ("🔒", "Tu alegi cine vede", "Fiecare postare poate fi publică, doar pentru prieteni sau doar pentru tine.")]
    rows = "".join(f"""<tr><td width="44" valign="top" style="font-size:24px;padding:8px 0;">{icon}</td>
<td valign="top" style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;"><strong style="color:{FOREST};">{title}</strong><br><span style="color:{MUTED};font-size:15px;">{text}</span></td></tr>""" for icon, title, text in tips)
    body = f"""<p style="margin:0 0 12px;">Bun venit, {escape(name)}! Adresa ta a fost confirmată și contul e gata.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:10px 0;">{rows}</table>
{_button(frontend_url("#/comunitate"), "Intră în comunitate")}"""
    text = f"Bun venit, {name}!\n\nAdresa ta a fost confirmată. Intră în comunitate: {frontend_url('#/comunitate')}"
    return _message(to, "Bun venit în Liberi laolaltă!", text, _layout("Contul tău e gata. Bun venit!", "Bun venit în comunitate", body))

def deliver(message: EmailMessage, folder) -> None:
    """Trimite prin SMTP (EMAIL_DELIVERY=smtp) sau salvează mesajul local, în folderul outbox (dezvoltare și teste)."""
    if os.getenv("EMAIL_DELIVERY", "file") == "smtp":
        with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=15) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(message)
    else:
        folder.mkdir(parents=True, exist_ok=True)
        (folder / (secrets.token_hex(16) + ".eml")).write_bytes(bytes(message))

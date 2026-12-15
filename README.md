# Liberi laolaltă

Împreună, liberi și în siguranță.

Pagină de prezentare în limba română pentru proiectul de rețea socială **Liberi laolaltă**. Conturile, postările și mesajele între membri nu sunt implementate; acest lucru este menționat explicit pe site.

Site static, fără dependențe externe, formulare, instrumente de analiză sau cookie-uri introduse de aplicație. Furnizorul de găzduire poate prelucra date tehnice de acces. Ilustrația SVG este inclusă în pagină.

## Previzualizare locală

Din acest director: `python -m http.server 8765 --bind 127.0.0.1`, apoi deschide `http://127.0.0.1:8765`.

## GitHub Pages

În Settings → Pages, alege Deploy from a branch, ramura `main`, directorul `/ (root)`. Fișierul `.nojekyll` permite servirea directă a fișierelor statice. Căile relative funcționează și sub `/liberi-laolalta/`.

## Fișiere

- `index.html`: conținut și ilustrație.
- `style.css`: aspect și adaptare pentru telefon.
- `script.js`: distribuirea sau copierea adresei paginii, numai la apăsarea butonului.
- `favicon.svg`: pictograma proiectului.

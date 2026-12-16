import { useState } from 'react';
import { Icon, type IconName } from './icons';
import PeopleArt from './PeopleArt';
import { Logo, Motif } from './ui';

const principles: {icon: IconName; title: string; text: string; note: string}[] = [
  {icon: 'smile', title: 'Liberi', text: 'Să ai propria voce. Să spui ce gândești, să alegi ce urmărești și să lași loc și altor păreri.', note: 'Vocea ta contează.'},
  {icon: 'users', title: 'Laolaltă', text: 'Să găsești oameni cu care ai ceva în comun. Să împărtășești o idee, să asculți o poveste, să începi o prietenie.', note: 'Legăturile dau sens.'},
  {icon: 'shield', title: 'În siguranță', text: 'Grija pentru oameni stă la temelia proiectului: respect pentru viața privată, limite clare și responsabilitate.', note: 'Grija începe cu noi.'},
];

const features: {icon: IconName; title: string; text: string}[] = [
  {icon: 'lock', title: 'Tu alegi cine vede', text: 'Fiecare postare poate fi publică, doar pentru prieteni sau doar pentru tine.'},
  {icon: 'chat', title: 'Conversații între prieteni', text: 'Mesaje private, cu fotografii și fișiere, doar cu oamenii pe care i-ai acceptat.'},
  {icon: 'store', title: 'Piața comunității', text: 'Lucruri care pot primi o nouă poveste, de la oameni din comunitate.'},
  {icon: 'shield', title: 'Blochezi oricând', text: 'Cine te deranjează nu îți mai vede postările și nu îți mai poate scrie.'},
];

const questions: [string, string][] = [
  ['Ce este „Liberi laolaltă”?', 'Un proiect de rețea socială românească, construit în jurul oamenilor, al libertății și al respectului.'],
  ['Pot să îmi creez deja un cont?', 'Formularul de înscriere este gata. Conturile se deschid pentru toată lumea odată cu lansarea serverului comunității.'],
  ['Această pagină îmi cere date personale?', 'Pagina de prezentare nu folosește instrumente de analiză, reclame sau cookie-uri. Furnizorul de găzduire poate prelucra date tehnice necesare afișării site-ului.'],
  ['Cum pot da ideea mai departe?', 'Folosește butonul „Împărtășește ideea” ca să distribui sau să copiezi linkul paginii.'],
];

export default function Landing() {
  const [shareStatus, setShareStatus] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  async function share() {
    const url = new URL(location.href); url.hash = '';
    try { if (navigator.share) { await navigator.share({title: 'Liberi laolaltă', text: 'Împreună, liberi și în siguranță.', url: url.href}); return; } }
    catch (error) { if (error instanceof Error && error.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url.href); setShareStatus('Link copiat. Îl poți trimite cui dorești.'); }
    catch { setShareStatus('Poți copia adresa din bara browserului.'); }
  }

  return (
    <div className="landing">
      <a className="skip" href="#continut">Sari la conținut</a>
      <header className="landing-header wrap">
        <Logo />
        <button className="icon-button menu-toggle" aria-expanded={menuOpen} aria-controls="landing-nav" aria-label="Meniu" onClick={() => setMenuOpen(!menuOpen)}>
          <Icon name={menuOpen ? 'x' : 'menu'} />
        </button>
        <nav id="landing-nav" className={'landing-nav' + (menuOpen ? ' is-open' : '')} aria-label="Navigare principală" onClick={() => setMenuOpen(false)}>
          <a href="#ideea">Ideea</a>
          <a href="#principii">Ce ne unește</a>
          <a href="#intrebari">Întrebări</a>
          <a className="button button-secondary button-small" href="#/comunitate">Intră în cont</a>
          <a className="button button-primary button-small" href="#/inregistrare">Creează cont</a>
        </nav>
      </header>

      <main id="continut">
        <section className="hero wrap" id="acasa" aria-labelledby="titlu">
          <div className="hero-copy">
            <p className="eyebrow">O idee românească. Un loc al nostru.</p>
            <h1 id="titlu">Liberi să fim noi.<br /><em>Mai bine laolaltă.</em></h1>
            <p className="lead">Oamenii fac o rețea să conteze. Un loc în care să ne întâlnim, să ne spunem ideile și să ne simțim în largul nostru.</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#/inregistrare">Creează-ți contul</a>
              <a className="button button-secondary" href="#/comunitate">Am deja cont</a>
            </div>
          </div>
          <figure className="hero-art" role="img" aria-label="Trei oameni diferiți, uniți într-un cerc al conversației și al prieteniei">
            <PeopleArt />
            <figcaption>Fiecare voce are loc.</figcaption>
          </figure>
        </section>

        <div className="band" aria-label="Valorile noastre">
          <Motif />
          <div className="band-inner wrap"><span>Mai multă apropiere</span><span>Libertate cu respect</span><span>Grijă unii pentru alții</span></div>
          <Motif />
        </div>

        <section className="section wrap split" id="ideea" aria-labelledby="ideea-titlu">
          <div>
            <p className="eyebrow">De aici pornim</p>
            <h2 id="ideea-titlu">Internetul e mare.<br /><em>Apropierea e personală.</em></h2>
          </div>
          <div className="prose">
            <p>„Liberi laolaltă” pornește de la o idee simplă: să ne fie mai ușor să fim noi înșine, fără să uităm de omul de dincolo de ecran.</p>
            <p>O rețea socială în limba română, în care conversațiile au rost, diferențele au loc, iar libertatea merge mână în mână cu respectul.</p>
            <blockquote>Un loc pentru oameni. Și pentru ceea ce îi apropie.</blockquote>
          </div>
        </section>

        <section className="section section-tinted" id="principii" aria-labelledby="principii-titlu">
          <div className="wrap">
            <div className="section-heading">
              <p className="eyebrow">Ce ne unește</p>
              <h2 id="principii-titlu">Trei cuvinte. <em>Același gând.</em></h2>
            </div>
            <div className="cards">
              {principles.map(item => (
                <article className="card principle" key={item.title}>
                  <span className="principle-icon"><Icon name={item.icon} size={26} /></span>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                  <span className="principle-note">{item.note}</span>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="section wrap" aria-labelledby="functii-titlu">
          <div className="section-heading">
            <p className="eyebrow">Ce găsești înăuntru</p>
            <h2 id="functii-titlu">Simplu, cald și <em>al tău.</em></h2>
          </div>
          <ul className="features">
            {features.map(item => (
              <li key={item.title}>
                <span className="feature-icon"><Icon name={item.icon} /></span>
                <div><h3>{item.title}</h3><p>{item.text}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section className="section wrap split" id="intrebari" aria-labelledby="intrebari-titlu">
          <div>
            <p className="eyebrow">Întrebări frecvente</p>
            <h2 id="intrebari-titlu">Un nume românesc.<br /><em>Un gând care ne adună.</em></h2>
            <div className="hero-actions">
              <button className="button button-secondary" type="button" onClick={share}>Împărtășește ideea</button>
            </div>
            <p className="muted small" role="status" aria-live="polite">{shareStatus}</p>
          </div>
          <div className="faq">
            {questions.map(([question, answer], index) => (
              <details key={question} open={index === 0}><summary>{question}</summary><p>{answer}</p></details>
            ))}
          </div>
        </section>

        <section className="closing">
          <Motif />
          <div className="wrap closing-inner">
            <p className="closing-title">Liberi laolaltă.</p>
            <p>Împreună, liberi și în siguranță.</p>
            <a className="button button-light" href="#/inregistrare">Alătură-te comunității</a>
          </div>
        </section>
      </main>

      <footer className="landing-footer wrap">
        <Logo />
        <p className="muted small">O idee românească. Oameni în centru.</p>
        <a href="#ideea">Despre proiect</a>
      </footer>
    </div>
  );
}

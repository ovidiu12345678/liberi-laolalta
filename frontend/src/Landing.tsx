import { useState } from 'react';
import { apiConfigured } from './api';
export default function Landing() {
  const [shareStatus,setShareStatus] = useState('');
  async function share() {
    const url = new URL(location.href); url.hash='';
    try { if(navigator.share) { await navigator.share({title:'Liberi laolaltă',text:'Împreună, liberi și în siguranță.',url:url.href}); return; } }
    catch(error) { if(error instanceof Error && error.name==='AbortError') return; }
    try { await navigator.clipboard.writeText(url.href); setShareStatus('Link copiat. Îl poți trimite cui dorești.'); }
    catch { setShareStatus('Poți copia adresa din bara browserului.'); }
  }
  return <>
  <a className="skip" href="#continut">Sari la conținut</a>
  <header className="header wrap">
    <a className="brand" href="#acasa" aria-label="Liberi laolaltă — Acasă"><svg viewBox="0 0 48 40" aria-hidden="true"><circle cx="17" cy="20" r="13"/><circle cx="31" cy="20" r="13"/></svg><span>Liberi <strong>laolaltă</strong></span></a>
    <nav aria-label="Navigare principală"><a href="#ideea">Ideea noastră</a><a href="#principii">Ce ne unește</a><a className="nav-pill" href="#/comunitate">{apiConfigured?'Comunitate':'Vezi comunitatea'}</a></nav>
  </header>
  <main id="continut">
    <section className="hero wrap" id="acasa" aria-labelledby="titlu">
      <div className="hero-copy">
        <p className="eyebrow"><span className="tiny-star" aria-hidden="true">✳</span> O idee românească. Un loc al nostru.</p>
        <h1 id="titlu">Liberi să fim noi.<br/><em>Mai bine <br/>laolaltă.</em></h1>
        <p className="intro">Oamenii fac o rețea să conteze. Ne dorim un loc în care să ne întâlnim, să ne spunem ideile și să ne simțim în largul nostru.</p>
        <a className="button primary" href="#ideea">Descoperă ideea</a>
        <p className="hero-note">Împreună, liberi și în siguranță.</p>
      </div>
      <div className="hero-art" role="img" aria-label="Trei oameni diferiți, uniți într-un cerc al conversației și al prieteniei">
        <div className="art-label label-top">Fiecare voce are loc.</div>
        <svg className="people-art" viewBox="0 0 560 560" aria-hidden="true">
          <circle cx="280" cy="280" r="246" fill="#dafaad"/>
          <circle cx="280" cy="280" r="211" fill="none" stroke="#173e35" strokeOpacity=".15" strokeDasharray="3 12" strokeWidth="2"/>
          <path d="M91 282C145 70 427 72 476 276M102 327C201 502 405 469 463 337" fill="none" stroke="#173e35" strokeWidth="2"/>
          <path d="M96 364Q100 295 165 294Q235 295 243 384L246 431Q166 458 91 405Z" fill="#497f6b"/>
          <path d="M139 288L140 318Q163 337 188 314L186 278" fill="#b57756"/>
          <ellipse cx="163" cy="251" rx="41" ry="48" fill="#c68c69"/>
          <path d="M121 257Q111 203 147 195Q199 177 207 231L202 255L191 227Q166 240 136 222L129 262Z" fill="#253a31"/>
          <path d="M126 380L142 341M208 379L197 342" stroke="#173e35" strokeOpacity=".35" strokeWidth="3" fill="none"/>
          <path d="M314 403Q318 321 394 319Q465 325 475 408Q405 468 312 438Z" fill="#f2a593"/>
          <path d="M342 278Q327 207 374 190Q433 174 439 249L451 323L333 326Z" fill="#52352d"/>
          <path d="M372 295L370 332Q391 349 411 330L407 289" fill="#da9e77"/>
          <ellipse cx="391" cy="265" rx="38" ry="49" fill="#e9b08a"/>
          <path d="M351 253Q347 208 388 204Q433 207 432 252Q397 242 380 221Q377 245 351 253Z" fill="#52352d"/>
          <path d="M351 397L362 364M436 398L425 364" fill="none" stroke="#a65f4c" strokeWidth="3"/>
          <path d="M200 472Q199 359 279 353Q362 353 365 478Q284 508 200 472Z" fill="#173e35"/>
          <path d="M258 330L257 363Q279 388 303 363L301 326" fill="#8f553c"/>
          <ellipse cx="280" cy="304" rx="42" ry="51" fill="#a96b48"/>
          <path d="M239 304Q224 266 246 250Q266 228 300 245Q327 242 325 282L318 304L309 274Q275 284 251 270L247 306Z" fill="#24372f"/>
          <path d="M248 370L279 395L312 369M234 443L245 410M329 444L319 410" fill="none" stroke="#80a28e" strokeWidth="3"/>
          <g fill="none" stroke="#173e35" strokeWidth="2.5" strokeLinecap="round"><path d="M154 268Q164 275 175 267M382 283Q392 290 401 282M269 321Q280 328 291 320"/></g>
          <g fill="#173e35"><circle cx="150" cy="253" r="2.4"/><circle cx="176" cy="253" r="2.4"/><circle cx="379" cy="266" r="2.4"/><circle cx="403" cy="266" r="2.4"/><circle cx="267" cy="306" r="2.4"/><circle cx="293" cy="306" r="2.4"/></g>
          <path d="M204 118Q204 97 227 97H313Q337 97 337 120V155Q337 178 314 178H267L242 200V178H227Q204 178 204 155Z" fill="#fff"/>
          <path d="M249 136Q247 122 259 123Q268 123 271 131Q275 123 284 123Q298 123 295 136Q291 149 271 159Q253 150 249 136Z" fill="#cf765f"/>
          <g stroke="#173e35" strokeWidth="3" strokeLinecap="round"><path d="M443 123V147M431 135H455M434 126L452 144M434 144L452 126"/><path d="M80 194V212M71 203H89"/></g>
        </svg>
        <div className="art-label label-bottom"><span aria-hidden="true">♡</span> Oameni. Idei. Legături.</div>
      </div>
    </section>
    <div className="ribbon" aria-label="Valorile noastre"><div className="wrap ribbon-inner"><span>Mai multă apropiere</span><span aria-hidden="true">✳</span><span>Libertate cu respect</span><span aria-hidden="true">✳</span><span>Grijă unii pentru alții</span></div></div>
    <section className="idea wrap section" id="ideea" aria-labelledby="ideea-titlu">
      <div><p className="eyebrow">De aici pornim</p><h2 id="ideea-titlu">Internetul e mare.<br/><em>Apropierea e personală.</em></h2></div>
      <div className="idea-text"><p>„Liberi laolaltă” pornește de la o idee simplă: să ne fie mai ușor să fim noi înșine, fără să uităm de omul de dincolo de ecran.</p><p>Ne imaginăm o rețea socială în limba română, în care conversațiile au rost, diferențele au loc, iar libertatea merge mână în mână cu respectul.</p><p className="statement">Un loc pentru oameni.<br/>Și pentru ceea ce îi apropie.</p></div>
    </section>
    <section className="principles-section" id="principii" aria-labelledby="principii-titlu"><div className="wrap section">
      <div className="section-heading"><p className="eyebrow">Ce ne unește</p><h2 id="principii-titlu">Trei cuvinte.<br/><em>Același gând.</em></h2><p>Principiile de la care vrem să construim.</p></div>
      <div className="principles">
        <article className="principle"><span className="principle-icon" aria-hidden="true">✳</span><h3>Liberi</h3><p>Să ai propria voce. Să poți spune ce gândești, să alegi ce urmărești și să lași loc și altor păreri.</p><span className="small-note">Vocea ta contează.</span></article>
        <article className="principle"><svg className="principle-icon" viewBox="0 0 48 40" aria-hidden="true"><circle cx="17" cy="20" r="12"/><circle cx="31" cy="20" r="12"/></svg><h3>Laolaltă</h3><p>Să găsești oameni cu care ai ceva în comun. Să împărtășești o idee, să asculți o poveste, să începi o prietenie.</p><span className="small-note">Legăturile dau sens.</span></article>
        <article className="principle"><svg className="principle-icon" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5L40 11V23Q40 35 24 43Q8 35 8 23V11Z"/><path d="M17 24L22 29L32 18"/></svg><h3>În siguranță</h3><p>Să punem grija pentru oameni la temelia proiectului: respect pentru viața privată, limite clare și responsabilitate.</p><span className="small-note">Grija începe cu noi.</span></article>
      </div>
    </div></section>
    <section className="welcome wrap section" id="inceput" aria-labelledby="inceput-titlu">
      <div className="welcome-copy"><p className="eyebrow">O poveste la început</p><h2 id="inceput-titlu">Un nume românesc.<br/><em>Un gând care ne adună.</em></h2><p>Aceasta este prima pagină a proiectului „Liberi laolaltă”. Momentan prezentăm ideea și valorile sale. Comunitatea online se pregătește de lansare.</p>{apiConfigured && <a className="button primary" href="#/comunitate">Intră în comunitate</a>} <button className="button primary" type="button" onClick={share} id="share">Împărtășește ideea</button><p className="share-status" id="share-status" role="status" aria-live="polite">{shareStatus}</p></div>
      <div className="questions" aria-label="Întrebări frecvente">
        <details open><summary>Ce este „Liberi laolaltă”?</summary><p>Este începutul unui proiect de rețea socială românească, inspirat de oameni liberi, conectați prin respect și încredere. Această pagină prezintă direcția proiectului.</p></details>
        <details><summary>Pot să îmi creez deja un cont?</summary><p>Nu încă. Pagina de prezentare este disponibilă, dar platforma cu înscriere, profiluri și conversații nu a fost lansată.</p></details>
        <details><summary>Această pagină îmi cere date personale?</summary><p>Pagina publică de prezentare nu include instrumente de analiză sau module de publicitate. Nu instalăm cookie-uri prin codul paginii. Furnizorul de găzduire poate prelucra date tehnice necesare servirii site-ului.</p></details>
        <details><summary>Cum pot da ideea mai departe?</summary><p>Folosește butonul „Împărtășește ideea” pentru a distribui sau copia linkul paginii. Tu alegi unde și cui îl trimiți.</p></details>
      </div>
    </section>
    <section className="closing"><div className="wrap"><p>Liberi laolaltă.</p><span>Împreună, liberi și în siguranță.</span></div></section>
  </main>
  <footer className="wrap footer"><a className="brand" href="#acasa"><svg viewBox="0 0 48 40" aria-hidden="true"><circle cx="17" cy="20" r="13"/><circle cx="31" cy="20" r="13"/></svg><span>Liberi <strong>laolaltă</strong></span></a><p>O idee românească. Oameni în centru.</p><a href="#inceput">Despre proiect</a></footer>
</>;
}

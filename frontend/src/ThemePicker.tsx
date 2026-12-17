import { useMemo, useState } from 'react';
import { Icon } from './icons';
import { families, getTheme, groups, patternUrl, themes, type Theme, type ThemeGroup } from './themes';

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const familyLabel = new Map(families.map(family => [family.id, family.label]));

function Swatch({theme, selected, onSelect}: {theme: Theme; selected: boolean; onSelect: () => void}) {
  const pattern = patternUrl(theme);
  return (
    <button type="button" className={'swatch' + (selected ? ' is-selected' : '')} aria-pressed={selected} onClick={onSelect}
      style={{backgroundColor: theme.bg, backgroundImage: pattern, backgroundSize: '90px', color: theme.ink}}>
      <span className="swatch-preview" aria-hidden="true">
        <span className="swatch-card" style={{background: theme.surface}}>
          <span className="swatch-line" style={{background: theme.primary}} />
          <span className="swatch-line swatch-line-short" style={{background: theme.ink, opacity: .25}} />
          <span className="swatch-dots">
            <span style={{background: theme.accent}} /><span style={{background: theme.secondary}} />
          </span>
        </span>
        {theme.emoji && <span className="swatch-emoji">{theme.emoji}</span>}
      </span>
      <span className="swatch-name">{theme.name}</span>
      {selected && <span className="swatch-check" style={{background: theme.primary, color: theme.mode === 'dark' ? theme.bg : '#fff'}}><Icon name="check" size={14} /></span>}
    </button>
  );
}

function Section({title, items, value, onChange}: {title: string; items: Theme[]; value: string; onChange: (id: string) => void}) {
  if (!items.length) return null;
  return (
    <section className="swatch-section">
      <h3 className="swatch-heading">{title} <span className="count">{items.length}</span></h3>
      <div className="swatches">
        {items.map(theme => <Swatch key={theme.id} theme={theme} selected={theme.id === value} onSelect={() => onChange(theme.id)} />)}
      </div>
    </section>
  );
}

export default function ThemePicker({value, onChange, busy}: {value: string; onChange: (id: string) => void; busy?: boolean}) {
  const [group, setGroup] = useState<ThemeGroup>(getTheme(value).group);
  const [family, setFamily] = useState('toate');
  const [query, setQuery] = useState('');
  const search = plain(query.trim());

  const sections = useMemo(() => {
    if (search) {
      const found = themes.filter(theme => plain(theme.name).includes(search) || plain(familyLabel.get(theme.family || '') || '').includes(search));
      return groups.map(item => ({title: item.label, items: found.filter(theme => theme.group === item.id)}));
    }
    const inGroup = themes.filter(theme => theme.group === group);
    if (group !== 'light' && group !== 'dark') return [{title: groups.find(item => item.id === group)!.label, items: inGroup}];
    const all = [
      {id: 'clasice', title: 'Clasice', items: inGroup.filter(theme => !theme.family)},
      ...families.map(item => ({id: item.id, title: item.label, items: inGroup.filter(theme => theme.family === item.id)})),
    ];
    return family === 'toate' ? all : all.filter(item => item.id === family);
  }, [search, group, family]);

  const total = sections.reduce((sum, section) => sum + section.items.length, 0);
  const showFamilies = !search && (group === 'light' || group === 'dark');

  return (
    <div className="theme-picker">
      <div className="search" role="search">
        <Icon name="search" />
        <label className="sr-only" htmlFor="theme-search">Caută o temă</label>
        <input id="theme-search" type="search" placeholder="Caută o temă: violet, Crăciun, zăpadă…" value={query} onChange={event => setQuery(event.target.value)} />
        {query && <button type="button" className="icon-button" onClick={() => setQuery('')} aria-label="Șterge căutarea"><Icon name="x" size={18} /></button>}
      </div>

      {!search && (
        <div className="segmented segmented-scroll" role="tablist" aria-label="Categorii de teme">
          {groups.map(item => (
            <button key={item.id} type="button" role="tab" aria-selected={group === item.id} onClick={() => { setGroup(item.id); setFamily('toate'); }}>
              {item.label} <span className="tab-count">{themes.filter(theme => theme.group === item.id).length}</span>
            </button>
          ))}
        </div>
      )}

      {showFamilies && (
        <div className="chips" role="group" aria-label="Familii de culori">
          {[{id: 'toate', label: 'Toate'}, {id: 'clasice', label: 'Clasice'}, ...families].map(item => (
            <button key={item.id} type="button" className={'chip-button' + (family === item.id ? ' is-active' : '')} aria-pressed={family === item.id} onClick={() => setFamily(item.id)}>
              {'hue' in item && <span className="chip-dot" style={{background: `hsl(${item.hue} ${Math.max(item.sat, 10)}% ${group === 'dark' ? 65 : 40}%)`}} />}
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="swatch-sections" aria-busy={busy}>
        {search && <p className="muted small" role="status">{total ? `${total} teme găsite` : 'Nicio temă cu acest nume.'}</p>}
        {sections.map(section => <Section key={section.title} title={section.title} items={section.items} value={value} onChange={onChange} />)}
      </div>
    </div>
  );
}

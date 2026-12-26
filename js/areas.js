/* CRM Personale — ambiti: a quale realtà appartengono progetti, attività e contatti.
 * SIAVS ed ETS sono due enti distinti: ogni progetto sta in uno solo, una persona può stare in entrambi. */
(function (root) {
  'use strict';

  const U = (typeof module === 'object' && module.exports) ? require('./utils.js') : root.CRMUtils;

  /* deals: false = l'ambito non ha una pipeline commerciale. */
  const AREAS = {
    siavs: {
      label: 'SIAVS', full: 'Skill Donor S.r.l. SIAVS', deals: true,
      lines: { volontariato: 'Volontariato di competenze', consulenza: 'Consulenza' },
    },
    ets: {
      label: 'ETS', full: 'Skill Donor APS ETS', deals: false,
      lines: { probono: 'Progetti pro bono', formazione: 'Formazione', associazione: 'Bandi e vita associativa' },
    },
    studio: { label: 'Studio', full: 'Libera professione', deals: true, lines: {} },
    personale: { label: 'Personale', full: 'Rete e candidature personali', deals: false, lines: {} },
  };

  /* Come gli ambiti si presentano nella barra in alto. La consulenza è un'unica area di lavoro, divisa al suo
   * interno tra SIAVS e Studio a seconda di chi segue il cliente; l'ente resta sempre indicato sul progetto. */
  const CLUSTERS = {
    impresa: {
      label: 'SIAVS e Studio', full: 'Volontariato di competenze e consulenza', deals: true, areas: ['siavs', 'studio'],
      groups: {
        volontariato: { label: 'Volontariato di competenze', places: ['siavs/volontariato'] },
        consulenza: { label: 'Consulenza', places: ['siavs/consulenza', 'studio'] },
      },
    },
    ets: {
      label: 'ETS', full: AREAS.ets.full, deals: false, areas: ['ets'],
      groups: Object.fromEntries(Object.entries(AREAS.ets.lines).map(([k, label]) => [k, { label, places: [`ets/${k}`] }])),
    },
    personale: { label: 'Personale', full: AREAS.personale.full, deals: false, areas: ['personale'], groups: {} },
  };

  /* Finché l'ambito non è indicato, si ricava dai tag già in uso. */
  const PROJECT_TAGS = {
    siavs: ['siavs', 'volontariato di competenze', "volontariato d'impresa", 'volontariato aziendale'],
    ets: ['aps ets', 'ets', 'aps', 'pro bono'],
    studio: ['studio', 'gcs legal'],
    personale: ['personale', 'rete', 'candidature'],
  };
  const LINE_TAGS = {
    volontariato: ['volontariato di competenze', "volontariato d'impresa", 'volontariato aziendale'],
    consulenza: ['consulenza', 'clienti'],
    probono: ['pro bono'],
    formazione: ['formazione'],
    associazione: ['bandi', 'vita associativa'],
  };
  const CONTACT_TAGS = {
    siavs: ['siavs', 'cliente siavs'],
    ets: ['ets', 'aps ets', 'donor', 'candidato donor', 'comitato etico', 'direttivo skill donor', 'socio'],
    studio: ['gcs legal'],
    personale: [],
  };

  /* Chi è una persona per l'ETS. Una persona può avere più ruoli. */
  const ETS_ROLES = {
    donor: ['Donor', (c, has) => has('donor')],
    candidati: ['Candidati Donor', (c, has) => has('candidato donor')],
    enti: ['Enti partner', (c, has) => c.category === 'ente' || (c.category === 'cliente' && has('ets'))],
    organi: ['Direttivo e Comitato Etico', (c, has) => has('direttivo skill donor') || has('comitato etico')],
  };

  const tagSet = (x) => new Set(U.parseTags(x.tags).map((t) => t.toLowerCase()));
  const hit = (set, words) => words.some((w) => set.has(w));

  /** Ambito e linea di un progetto o di un'opportunità. */
  function placeOf(p) {
    const tags = tagSet(p);
    const area = AREAS[p.area] ? p.area : Object.keys(PROJECT_TAGS).find((a) => hit(tags, PROJECT_TAGS[a])) || '';
    if (!area) return { area: '', line: '' };
    const lines = Object.keys(AREAS[area].lines);
    const line = lines.includes(p.line) ? p.line : (AREAS[p.area] ? '' : lines.find((l) => hit(tags, LINE_TAGS[l])) || '');
    return { area, line };
  }

  /** Ambiti di un contatto: quelli indicati a mano (o ricavati dai tag) più quelli dei suoi progetti. */
  function areasOf(c, fromProjects = []) {
    const tags = tagSet(c);
    const own = Array.isArray(c.areas) ? c.areas
      : Object.keys(CONTACT_TAGS).filter((a) => hit(tags, CONTACT_TAGS[a]) || (a === 'ets' && c.category === 'ente'));
    const all = new Set([...own, ...fromProjects]);
    return Object.keys(AREAS).filter((a) => all.has(a));
  }

  function etsRolesOf(c) {
    const tags = tagSet(c);
    return Object.keys(ETS_ROLES).filter((k) => ETS_ROLES[k][1](c, (t) => tags.has(t)));
  }

  /** "siavs/consulenza" <-> { area, line }: un solo campo nei moduli. */
  const toKey = ({ area, line }) => (area ? area + (line ? `/${line}` : '') : '');
  function fromKey(key) {
    const [area, line = ''] = String(key || '').split('/');
    return AREAS[area] ? { area, line: AREAS[area].lines[line] ? line : '' } : { area: '', line: '' };
  }

  /** Il posto { area, line } rientra nel raggruppamento (o nel singolo ambito) e nella voce scelti? */
  function within(place, key, group = '') {
    const c = CLUSTERS[key];
    if (!c) return place.area === key && (!group || place.line === group);
    return c.areas.includes(place.area) && (!group || !!c.groups[group] && c.groups[group].places.includes(toKey(place)));
  }

  const areasIn = (key) => (CLUSTERS[key] ? CLUSTERS[key].areas : [key]);

  /** Opzioni per il campo "Ambito": gli ambiti con più linee diventano un gruppo. */
  function placeOptions({ dealsOnly = false } = {}) {
    return Object.entries(AREAS).filter(([, a]) => !dealsOnly || a.deals).map(([k, a]) => {
      const lines = Object.entries(a.lines);
      return lines.length ? { group: `${a.label} · ${a.full}`, options: lines.map(([l, label]) => [`${k}/${l}`, `${a.label} – ${label}`]) }
        : [k, k === 'studio' ? 'Studio – Consulenza' : `${a.label} – ${a.full}`];
    });
  }

  /** Un'opportunità è un progetto con una fase commerciale non ancora arrivata all'incarico. */
  const isDeal = (p) => !!p.stage && p.stage !== 'Incarico';

  const API = { AREAS, CLUSTERS, within, areasIn, ETS_ROLES, placeOf, areasOf, etsRolesOf, toKey, fromKey, placeOptions, isDeal };
  if (typeof module === 'object' && module.exports) module.exports = API;
  else root.CRMAreas = API;
})(typeof window !== 'undefined' ? window : globalThis);

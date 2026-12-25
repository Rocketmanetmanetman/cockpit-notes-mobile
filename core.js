// core.js — LOGIQUE PURE de l'application mobile de notes du Cockpit.
//
// Aucune de ces fonctions ne touche le DOM, IndexedDB ni le réseau : c'est ce qui les rend
// testables isolément (`tests.html`) et ce qui garde le téléphone simple. La séparation
// logique pure / stockage / interface est reprise telle quelle de l'application de budget,
// qui l'a éprouvée en service réel.
//
// **Le contrat de fichiers (§4 de la spec) vit ici et nulle part ailleurs.** Il est figé et
// versionné : un lecteur qui ne comprend pas une version la refuse PROPREMENT plutôt que
// d'ingérer des données à moitié ; les champs inconnus sont ignorés.
(function (global) {
  'use strict';

  var FORMAT_LOT = 'cockpit-notes-lot';
  var FORMAT_PROJETS = 'cockpit-projets';
  var FORMAT_BACKLOGS = 'cockpit-backlogs';
  var FORMAT_NOTES = 'cockpit-notes';
  var VERSION = 1;
  // Le lot a sa version à lui : 3 depuis que les notes se corrigent des deux côtés, 4 quand il
  // porte aussi des idées, 5 quand il porte leurs catégories, 6 des tickets et leurs colonnes
  // (24-12-2026).
  var VERSION_LOT = 3;
  var VERSION_LOT_IDEES = 4;
  var VERSION_LOT_CATEGORIES = 5;
  var VERSION_LOT_TICKETS = 6;

  // Trait de séparation inséré DANS le corps de la note (D5). Il voyage avec le texte :
  // le PC le voit tel quel, et le fichier disque le montre comme une ligne de tirets.
  // Même chaîne des trois côtés — Rust, front du Cockpit, téléphone.
  var SEPARATEUR = '----------------------------------------';

  function deux(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // ---- Dates (heure locale du téléphone) ----

  // 'AAAA-MM-JJ' d'une date.
  function dateISO(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate());
  }

  // 'AAAA-MM-JJ HH:MM:SS' — l'instant réel d'une saisie ou d'une génération de lot.
  function horodatage(d) {
    d = d || new Date();
    return (
      dateISO(d) + ' ' + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' + deux(d.getSeconds())
    );
  }

  // 'AAAA-MM-JJ' → 'JJ/MM/AAAA' (affichage).
  function dateFr(iso) {
    if (!iso || iso.length < 10) return iso || '';
    return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
  }

  // 'AAAA-MM-JJ HH:MM:SS' → 'JJ/MM/AAAA à HH:MM' (dates des référentiels).
  function horodatageFr(valeur) {
    if (!valeur) return '';
    var jour = dateFr(valeur.slice(0, 10));
    return valeur.length >= 16 ? jour + ' à ' + valeur.slice(11, 16) : jour;
  }

  // La date et l'heure d'un objet, à l'heure du téléphone. ⚠️ Une version, et la création d'une idée
  // ou d'un ticket, sont en heure universelle (« Z ») ; la création d'une note est déjà à l'heure
  // d'ici.
  function dateHeure(valeur) {
    var instant = /Z$/.test(valeur || '') ? Date.parse(valeur) : NaN;
    return horodatageFr(isNaN(instant) ? valeur : horodatage(new Date(instant)));
  }

  // Validation stricte, années bissextiles comprises (mêmes bornes que le backend PC).
  function dateValide(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    var a = Number(iso.slice(0, 4));
    var m = Number(iso.slice(5, 7));
    var j = Number(iso.slice(8, 10));
    if (a < 1900 || a > 2200 || m < 1 || m > 12 || j < 1) return false;
    var d = new Date(a, m - 1, j);
    return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j;
  }

  // Grille d'un mois pour le mini-calendrier maison (jamais le sélecteur système) :
  // 6 semaines de 7 jours, lundi en tête, chaque case portant sa date ISO.
  function grilleMois(annee, mois) {
    var premier = new Date(annee, mois, 1);
    var decalage = (premier.getDay() + 6) % 7; // 0 = lundi
    var cases = [];
    for (var i = 0; i < 42; i++) {
      var d = new Date(annee, mois, 1 - decalage + i);
      cases.push({ iso: dateISO(d), jour: d.getDate(), horsMois: d.getMonth() !== mois });
    }
    return cases;
  }

  var MOIS_FR = [
    'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
    'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
  ];

  function nomMois(mois) {
    return MOIS_FR[mois] || '';
  }

  // ---- UUID ----

  // `crypto.randomUUID` est disponible en contexte sécurisé (la PWA est servie en HTTPS
  // par GitHub Pages) ; le repli couvre les navigateurs anciens et les tests hors HTTPS.
  function uuid() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // ---- Le lot (téléphone → PC) ----

  // `lot AAAA-MM-JJ HHhMMmSS <6 hex>.json` : les 6 hexadécimaux sont le début de l'UUID du
  // lot (collision impossible, même à deux envois dans la même seconde), et l'ordre
  // alphabétique des noms EST l'ordre chronologique.
  function lotFilename(lotUuid, d) {
    d = d || new Date();
    var court = String(lotUuid || '').replace(/[^0-9a-f]/gi, '').slice(0, 6).toLowerCase();
    while (court.length < 6) court += '0';
    return (
      'lot ' + dateISO(d) + ' ' + deux(d.getHours()) + 'h' + deux(d.getMinutes()) + 'm' +
      deux(d.getSeconds()) + ' ' + court + '.json'
    );
  }

  // Une note typée (SPEC notes typées §3.1) : elle porte un `genre` et une `charge`.
  function noteTypee(n) {
    return !!n && (n.genre === 'ticket' || n.genre === 'idee');
  }

  // Construit l'objet conforme au contrat. Il ne recopie QUE les champs du contrat : ce qui
  // sert au téléphone seul (`transmis_le`) ne part jamais.
  function buildLot(notes, lotUuid, genereLe, idees, categories, tickets, colonnes) {
    var lot = {
      format: FORMAT_LOT,
      version: VERSION_LOT,
      lot: lotUuid,
      genere_le: genereLe,
      notes: (notes || []).map(function (n) {
        return {
          uuid: n.uuid,
          texte: n.texte,
          date: n.date,
          cible: n.cible || null,
          cible_nom: n.cible_nom || '',
          cree_le: n.cree_le || null,
          genre: noteTypee(n) ? n.genre : 'note',
          charge: noteTypee(n) ? n.charge || null : null,
          modifie_le: n.modifie_le || null,
          epinglee: n.epinglee === true,
          etat: n.etat || 'active',
        };
      }),
    };
    if (idees && idees.length > 0) {
      lot.version = VERSION_LOT_IDEES;
      lot.idees = idees.map(ideePourLePc);
    }
    if (categories && categories.length > 0) {
      lot.version = VERSION_LOT_CATEGORIES;
      lot.categories = categories.map(categoriePourLePc);
    }
    if ((tickets && tickets.length > 0) || (colonnes && colonnes.length > 0)) {
      lot.version = VERSION_LOT_TICKETS;
      lot.tickets = (tickets || []).map(ticketPourLePc);
      lot.colonnes = (colonnes || []).map(categoriePourLePc);
    }
    return lot;
  }

  // ⚠️ `famille` : le PC distingue `null` (elle n'en a pas) et rien (ce téléphone n'en sait rien : une
  // catégorie d'avant la v38, que le PC n'a pas encore rendue). Un `null` de trop effacerait la sienne.
  function categoriePourLePc(c) {
    var rang = {
      uuid: c.uuid,
      cible: c.cible,
      libelle: c.libelle,
      couleur: c.couleur,
      etat: c.etat,
      vers: c.vers || null,
      modifie_le: c.modifie_le,
    };
    if (c.famille !== undefined) rang.famille = c.famille || null;
    return rang;
  }

  function ticketPourLePc(t) {
    var morceaux = ideeDeTexte(t.texte);
    return {
      uuid: t.uuid,
      titre: morceaux.titre,
      description: morceaux.description,
      cible: t.cible || null,
      cible_nom: t.cible_nom || '',
      // Celle qu'il désigne, même supprimée depuis : le PC sait où sont allés les autres.
      colonne: t.colonne || null,
      date_nature: t.date_nature || null,
      date_valeur: t.date_valeur || null,
      rappel: t.rappel === true,
      prioritaire: t.prioritaire === true,
      liens: liensPropres(t.liens),
      // Archivé, il l'est resté au PC : c'est lui seul qui archive.
      etat: t.etat === 'corbeille' || t.etat === 'effacee' ? 'corbeille' : 'active',
      modifie_le: t.modifie_le || null,
      ouvert_le: t.ouvert_le || null,
      cree_le: t.cree_le || null,
    };
  }

  function ideePourLePc(n) {
    var morceaux = ideeDeTexte(n.texte);
    return {
      uuid: n.uuid,
      titre: morceaux.titre,
      description: morceaux.description,
      cible: n.cible || null,
      cible_nom: n.cible_nom || '',
      // Celle qu'elle désigne, même supprimée depuis : le PC sait où sont allées les autres.
      categorie: n.categorie || null,
      categorie_id: typeof n.categorie_id === 'number' ? n.categorie_id : null,
      coup_de_coeur: n.epinglee === true,
      etat: n.etat === 'archivee' ? 'de_cote' : n.etat || 'active',
      modifie_le: n.modifie_le || null,
      cree_le: n.cree_le || null,
    };
  }

  // Un emoji coupé en deux rendrait tout le fichier illisible au PC, les autres notes avec.
  function lotJson(lot) {
    return JSON.stringify(lot, function (cle, valeur) {
      return typeof valeur === 'string' && valeur.toWellFormed ? valeur.toWellFormed() : valeur;
    }, 2);
  }

  // ---- Les référentiels (PC → téléphone) ----

  // Reconnaît SEUL lequel de ses fichiers il reçoit, à son en-tête : on n'a pas à
  // choisir un type avant d'ouvrir le fichier. Renvoie toujours un objet de forme stable.
  function parseReferentiel(texte) {
    var brut;
    try {
      brut = JSON.parse(texte);
    } catch (e) {
      return { ok: false, erreur: "Ce fichier n'est pas lisible (JSON invalide)." };
    }
    if (!brut || typeof brut !== 'object') {
      return { ok: false, erreur: "Ce fichier n'est pas un référentiel du Cockpit." };
    }
    var genre = brut.format === FORMAT_PROJETS ? 'projets'
      : brut.format === FORMAT_BACKLOGS ? 'backlogs'
        : brut.format === FORMAT_NOTES ? 'notes'
          : null;
    if (!genre) {
      return {
        ok: false,
        erreur: "Ce fichier ne vient pas du Cockpit (projets.json, backlogs.json ou notes.json).",
      };
    }
    if (brut.version !== VERSION) {
      return {
        ok: false,
        versionInconnue: true,
        erreur:
          'Ce fichier est en version ' + brut.version + ', que cette application ne comprend pas. ' +
          'Mets à jour l\'application avant de le charger.',
      };
    }
    if (genre === 'notes') {
      return {
        ok: true,
        genre: genre,
        genere_le: brut.genere_le || '',
        notes: Array.isArray(brut.notes) ? brut.notes : [],
        corbeille: Array.isArray(brut.corbeille) ? brut.corbeille : [],
      };
    }
    var liste = Array.isArray(brut.projets) ? brut.projets : [];
    return {
      ok: true,
      genre: genre,
      genere_le: brut.genere_le || '',
      projets: liste,
      // Colonne RDV **globale** (backlogs uniquement) : tous les RDV de tous les projets
      // actifs, comme au Cockpit. Champ additif — un instantané plus ancien n'en a pas, et
      // l'écran retombe alors sur la colonne RDV propre à chaque projet.
      rdv: Array.isArray(brut.rdv) ? brut.rdv : [],
      // Les idées vivantes (backlogs), ou `null` : un Cockpit d'avant ne leur donne pas d'identité.
      idees: genre === 'backlogs' ? ideesDuPc(brut, liste) : null,
      // Leurs catégories (backlogs), ou `null` : un Cockpit d'avant ne sait pas recevoir les nôtres.
      categories: genre === 'backlogs' ? categoriesDuPc(brut, liste) : null,
      // Les tickets et leurs colonnes, sur la même règle.
      tickets: genre === 'backlogs' ? ticketsDuPc(brut, liste) : null,
      colonnes: genre === 'backlogs' ? colonnesDuPc(brut, liste) : null,
      // Le projet choisi à l'ouverture des idées (projets).
      projet_idees: brut.projet_idees || null,
    };
  }

  // ---- Les notes vivantes (23-12-2026) ----
  //
  // Une note se corrige sur le téléphone et sur le PC. À deux versions, **la plus récente
  // gagne**, selon `modifie_le` : une heure UTC à la milliseconde, qui se compare comme une
  // chaîne. `transmis_le` est la version que le PC a déjà reçue ou donnée : une note est à
  // envoyer tant que les deux diffèrent.

  // Toujours APRÈS la version qu'on corrige : une horloge en retard ferait sinon perdre une
  // correction pourtant plus récente.
  function heureApres(precedente) {
    var maintenant = new Date().toISOString();
    if (!precedente || maintenant > precedente) return maintenant;
    return new Date(Date.parse(precedente) + 1).toISOString();
  }

  function aEnvoyer(n) {
    return n.modifie_le !== n.transmis_le;
  }

  // Une note écrite avant cette version. Déjà envoyée : c'est le PC qui sait ce qu'elle est
  // devenue (rangée, jetée), elle prendra la sienne quelle que soit son heure. En attendant, elle
  // se montre dans les archives : remettre en avant tout ce qui a été jeté tromperait. Jamais
  // envoyée : elle part, datée de son écriture.
  function mettreNoteANiveau(n, envoyee) {
    if (typeof n.modifie_le === 'string') return n;
    var ecrite = envoyee ? NaN : Date.parse(String(n.cree_le || '').replace(' ', 'T'));
    return Object.assign({}, n, {
      genre: noteTypee(n) ? n.genre : 'note',
      charge: noteTypee(n) ? n.charge || null : null,
      epinglee: false,
      etat: envoyee ? 'archivee' : 'active',
      modifie_le: envoyee ? '' : (isNaN(ecrite) ? new Date() : new Date(ecrite)).toISOString(),
      transmis_le: '',
    });
  }

  // Ce que les notes du PC changent ici. Rend les seules notes à réécrire. À heure égale le PC
  // l'emporte ; une note absente de son fichier n'est JAMAIS touchée.
  function fusionnerNotes(locales, duPc, corbeille, meme) {
    var pareille = meme || memeNote;
    var ici = {};
    locales.forEach(function (n) { ici[n.uuid] = n; });
    var changees = [];
    function battue(locale, venue) {
      return !locale || (venue.modifie_le >= locale.modifie_le &&
        (venue.modifie_le !== locale.modifie_le || aEnvoyer(locale) || !pareille(locale, venue)));
    }
    duPc.forEach(function (venue) {
      if (!venue || !venue.uuid || typeof venue.modifie_le !== 'string') return;
      var locale = ici[venue.uuid];
      if (!battue(locale, venue)) return;
      changees.push(Object.assign({}, locale, venue, { transmis_le: venue.modifie_le }));
    });
    corbeille.forEach(function (jetee) {
      var locale = jetee && ici[jetee.uuid];
      if (!locale || jetee.modifie_le < locale.modifie_le) return;
      if (locale.etat === 'corbeille' && locale.modifie_le === jetee.modifie_le && !aEnvoyer(locale)) return;
      changees.push(Object.assign({}, locale, {
        etat: 'corbeille', modifie_le: jetee.modifie_le, transmis_le: jetee.modifie_le,
      }));
    });
    return changees;
  }

  // Parmi les notes d'ici, celles que le PC va remplacer sans jamais avoir reçu leur texte : il
  // faut le lui envoyer d'abord, c'est lui qui garde les versions perdues.
  function perduesSansEnvoi(locales, changees) {
    var suites = {};
    changees.forEach(function (n) { suites[n.uuid] = n; });
    return locales.filter(function (n) {
      return suites[n.uuid] && aEnvoyer(n) && !noteVide(n.texte) && suites[n.uuid].texte !== n.texte;
    });
  }

  function memeNote(a, b) {
    return ['texte', 'etat', 'genre', 'cible', 'cible_nom', 'epinglee'].every(function (c) {
      return a[c] === b[c];
    });
  }

  // ---- Les idées vivantes (24-12-2026) ----
  //
  // Mêmes gestes, même fusion que les notes, et la même forme ici : `texte` porte le titre sur sa
  // première ligne et la page dessous, `archivee` veut dire « de côté », `epinglee` le coup de
  // cœur. Seule leur rangée en base est à part.

  function joindreIdee(titre, page) {
    return titre + '\n' + page;
  }

  function separerIdee(texte) {
    var fin = String(texte || '').indexOf('\n');
    return fin === -1 ? { titre: String(texte || ''), page: '' }
      : { titre: texte.slice(0, fin), page: texte.slice(fin + 1) };
  }

  // Ce que le PC en gardera. Une idée a toujours un titre : écrite d'un trait dans la page, ou
  // dictée, elle prend sa première ligne. Même règle que sur le PC (`vueIdees.ts`).
  function ideeDeTexte(texte) {
    var morceaux = separerIdee(texte);
    var page = morceaux.page.replace(/\s+$/, '');
    if (morceaux.titre.trim() !== '') return { titre: morceaux.titre.trim(), description: page };
    var decoupee = decouperNote(page);
    return decoupee.titre !== '' ? decoupee : { titre: 'Sans titre', description: page };
  }

  // Le texte d'une idée tel qu'elle se rouvre : avec son titre en place.
  function texteIdee(texte) {
    if (noteVide(texte)) return '';
    var propre = ideeDeTexte(texte);
    return joindreIdee(propre.titre, propre.description);
  }

  // Les idées de `backlogs.json`, sous la forme d'ici.
  function ideesDuPc(brut, projets) {
    if (!Array.isArray(brut.idees_corbeille)) return null;
    var idees = [];
    projets.forEach(function (p) {
      (categoriesDe(p) || []).forEach(function (c) {
        [['active', c.idees], ['archivee', c.idees_de_cote]].forEach(function (lot) {
          (Array.isArray(lot[1]) ? lot[1] : []).forEach(function (i) {
            if (!i || !i.uuid) return;
            idees.push({
              uuid: i.uuid,
              texte: joindreIdee(String(i.titre || '').replace(/\s*\n\s*/g, ' '), String(i.description || '')),
              cible: p.cle,
              cible_nom: p.nom || '',
              categorie: c.uuid || null,
              categorie_id: c.id,
              epinglee: i.coup_de_coeur === true,
              etat: lot[0],
              liens: liensPropres(i.liens),
              modifie_le: i.modifie_le,
              cree_le: i.cree_le || null,
            });
          });
        });
      });
    });
    return {
      idees: idees,
      corbeille: brut.idees_corbeille,
      effacees: Array.isArray(brut.idees_effacees) ? brut.idees_effacees : [],
    };
  }

  // `effacees` : supprimées pour de bon au PC. Elles quittent l'écran quelle que soit leur heure,
  // sans être purgées d'ici.
  function fusionnerIdees(locales, recues) {
    var heures = {};
    locales.forEach(function (n) { heures[n.uuid] = n.modifie_le; });
    var effacees = recues.effacees
      .filter(function (uuid) { return heures[uuid] !== undefined; })
      .map(function (uuid) { return { uuid: uuid, modifie_le: heures[uuid] }; });
    return fusionnerNotes(locales, recues.idees, recues.corbeille, memeIdee)
      .concat(fusionnerNotes(locales, [], effacees));
  }

  // Celles d'ici dont le PC n'a pas la dernière version, et qu'il va remplacer ou retirer.
  function perduesIdees(locales, recues) {
    return perduesSansEnvoi(locales, fusionnerIdees(locales, recues)).concat(locales.filter(function (n) {
      return aEnvoyer(n) && !noteVide(n.texte) && recues.effacees.indexOf(n.uuid) !== -1;
    }));
  }

  // ⚠️ Le PC rend le titre qu'il a tiré de la page : c'est la même idée. La prendre pour une autre
  // déplacerait la première ligne sous les yeux de celui qui écrit.
  function memeIdee(a, b) {
    return memeTexte(a, b) &&
      ['etat', 'cible', 'cible_nom', 'categorie', 'categorie_id', 'epinglee'].every(function (c) { return a[c] === b[c]; });
  }

  function memeTexte(a, b) {
    return (a.texte === b.texte || texteIdee(a.texte) === texteIdee(b.texte)) &&
      JSON.stringify(a.liens || []) === JSON.stringify(b.liens || []);
  }

  // ---- Les catégories d'idées (24-12-2026, au soir) ----
  //
  // Elles se créent, se renomment, se recolorent et se suppriment ici comme sur le PC, et la plus
  // récente gagne. À ne pas défaire :
  //  - `uuid` est leur identité ; `id`, leur numéro au PC, manque tant qu'il ne les connaît pas ;
  //  - une supprimée reste ici, avec `vers`, celle qui a reçu ses idées : une idée qui la cite suit ce
  //    chemin (`categorieDe`). Ces idées ne sont donc ni réécrites ni datées ;
  //  - la couleur est une clé, la même qu'au PC (CLAUDE.md §5), jamais un hex ;
  //  - une famille (25-12-2026) n'est qu'un nom porté par ses catégories, comme pour les colonnes. Elle se
  //    corrige et se date avec elles ; leur ordre ne se règle qu'au PC.
  var COULEURS = {
    terracotta: '#C86234', ocre: '#D6A62A', sable: '#C4A878', sauge: '#7C9B86', turquoise: '#17878A',
    bleu: '#4A8FBE', ardoise: '#34505A', indigo: '#5A52A6', prune: '#7E3B6A', rose: '#BC5578',
    gris: '#8D949B', encre: '#26282A',
  };
  // Les mêmes plafonds qu'au PC. Une colonne : « Fait » comprise.
  var CATEGORIES_MAX = 60;
  var COLONNES_MAX = 60;
  var FAMILLE_MAX = 40;

  // Les catégories de `backlogs.json`, sous la forme d'ici.
  function categoriesDuPc(brut, projets) {
    if (!Array.isArray(brut.categories_effacees)) return null;
    var categories = [];
    projets.forEach(function (p) {
      (categoriesDe(p) || []).forEach(function (c, rang) {
        if (!c || !c.uuid) return;
        categories.push({
          uuid: c.uuid, id: c.id, cible: p.cle, libelle: c.libelle, couleur: c.cle_couleur, ordre: rang,
          famille: c.famille === undefined ? undefined : c.famille || null,
          etat: 'active', vers: null, modifie_le: c.modifie_le,
        });
      });
    });
    return { categories: categories, effacees: brut.categories_effacees };
  }

  // Ce que les catégories du PC changent ici, même règle que les notes : à heure égale le PC
  // l'emporte, et ce dont il ne parle pas n'est jamais touché. Le numéro et l'ordre viennent toujours
  // de lui, même quand le nom d'ici est plus récent ; la famille aussi, tant qu'on ne la connaît pas ici.
  function fusionnerCategories(locales, recues) {
    var ici = {};
    locales.forEach(function (c) { ici[c.uuid] = c; });
    var changees = [];
    function poser(locale, venue, duPc) {
      var suite = venue.modifie_le >= locale.modifie_le
        ? Object.assign({}, locale, venue, { transmis_le: venue.modifie_le, rendu_le: venue.modifie_le })
        : Object.assign({}, locale, duPc);
      if (Object.keys(suite).some(function (c) { return suite[c] !== locale[c]; })) changees.push(suite);
    }
    recues.categories.forEach(function (c) {
      if (typeof c.modifie_le !== 'string') return;
      var locale = ici[c.uuid] || { modifie_le: '' };
      poser(locale, c, { id: c.id, ordre: c.ordre, famille: locale.famille === undefined ? c.famille : locale.famille });
    });
    recues.effacees.forEach(function (e) {
      if (!e || !ici[e.uuid] || typeof e.modifie_le !== 'string') return;
      poser(ici[e.uuid], { etat: 'supprimee', vers: e.vers || null, modifie_le: e.modifie_le }, {});
    });
    return changees;
  }

  // Les catégories gardées par la v37 n'ont pas de famille, alors que le dernier `backlogs.json` reçu les
  // disait. Rien d'autre ne vient de ce vieux fichier, et rien n'est daté.
  function completerFamilles(locales, recues) {
    var familles = {};
    recues.categories.forEach(function (c) { familles[c.uuid] = c.famille; });
    return locales
      .filter(function (c) { return c.famille === undefined && familles[c.uuid] !== undefined; })
      .map(function (c) { return Object.assign({}, c, { famille: familles[c.uuid] }); });
  }

  // La catégorie où une idée se range, parmi celles de son projet, supprimées comprises. Une idée que
  // rien ne range est là où le PC la mettrait.
  function categorieDe(n, categories) {
    function trouver(champ, valeur) {
      return valeur ? categories.filter(function (c) { return c[champ] === valeur; })[0] : undefined;
    }
    var c = trouver('uuid', n.categorie) || trouver('id', n.categorie_id);
    // Deux supprimées l'une vers l'autre tourneraient en rond.
    for (var pas = 0; c && c.etat === 'supprimee' && pas < 50; pas++) c = trouver('uuid', c.vers);
    return c && c.etat !== 'supprimee' ? c
      : categorieAccueil(categories.filter(function (x) { return x.etat !== 'supprimee'; }));
  }

  // Celles qu'un lot emporte : toutes celles que le PC n'a pas encore rendues telles quelles, déjà
  // envoyées ou non (`rendu_le`). ⚠️ Drive ne livre pas les fichiers dans l'ordre : lue avant sa
  // catégorie, ou avant la suppression qui a libéré son nom, une idée serait rangée ailleurs.
  function categoriesDuLot(categories, idees) {
    if ((idees || []).length === 0 && !categories.some(aEnvoyer)) return [];
    return categories.filter(function (c) { return c.rendu_le !== c.modifie_le; });
  }

  // Dans l'ordre du PC ; celles d'ici, qu'il n'a pas encore rendues, à la fin.
  function trierCategories(categories) {
    function rang(c) { return typeof c.ordre === 'number' ? c.ordre : Infinity; }
    return categories.slice().sort(function (a, b) {
      return rang(a) === rang(b) ? (a.cree_le || '') < (b.cree_le || '') ? -1 : 1 : rang(a) - rang(b);
    });
  }

  function nomPropre(brut) {
    return String(brut || '').trim().replace(/\s+/g, ' ');
  }

  // Une famille telle que le PC la gardera. `null` : sans famille.
  function famillePropre(brut) {
    return Array.from(nomPropre(brut)).slice(0, FAMILLE_MAX).join('').trim() || null;
  }

  // Où une idée neuve se pose : « Vrac », sinon la première. Même choix que le PC.
  function categorieAccueil(categories) {
    var siennes = categories || [];
    var vrac = siennes.filter(function (c) { return String(c.libelle || '').trim().toLowerCase() === 'vrac'; })[0];
    return vrac || siennes[0] || null;
  }

  // ---- Les tickets et leurs colonnes (24-12-2026, au soir) ----
  //
  // Un ticket a la forme d'une idée ici : `texte` porte son titre et sa page. Une colonne a celle d'une
  // catégorie, avec sa famille en plus, et se fusionne comme elle. À ne pas défaire :
  //  - `colonne: null` est un rendez-vous à venir ; honoré, il est dans « Fait » (`terminale`) ;
  //  - un ticket suit sa colonne supprimée, sans être réécrit ni daté (`colonneDe`) ;
  //  - `ordre` et `partages` ne viennent que du PC, et ne datent pas un ticket ;
  //  - `archivee` et `effacee` ne se montrent nulle part : le PC l'a archivé, ou effacé pour de bon.

  // Les tickets de `backlogs.json`, sous la forme d'ici. `null` : un PC d'avant ne saurait pas
  // recevoir les nôtres.
  function ticketsDuPc(brut, projets) {
    var disparus = brut.tickets_disparus;
    if (!disparus || typeof disparus !== 'object') return null;
    var tickets = [];
    var noms = {};
    function poser(t, cible, etat, rang) {
      if (!t || !t.uuid) return;
      tickets.push({
        uuid: t.uuid,
        texte: joindreIdee(String(t.titre || '').replace(/\s*\n\s*/g, ' '), String(t.description || '')),
        cible: cible,
        cible_nom: noms[cible] || '',
        colonne: t.colonne || null,
        date_nature: t.date_nature || null,
        date_valeur: t.date_valeur || null,
        rappel: t.prioritaire_home === true,
        prioritaire: t.prioritaire === true,
        liens: liensPropres(t.liens),
        partages: Array.isArray(t.partages) ? t.partages : [],
        ordre: rang,
        etat: etat,
        modifie_le: t.modifie_le,
        cree_le: t.cree_le || null,
      });
    }
    projets.forEach(function (p) {
      noms[p.cle] = p.nom || '';
      (Array.isArray(p.colonnes) ? p.colonnes : []).forEach(function (c) {
        (c && Array.isArray(c.tickets) ? c.tickets : []).forEach(function (t, rang) { poser(t, p.cle, 'active', rang); });
      });
    });
    (disparus.corbeille || []).forEach(function (t) { poser(t, t && t.projet, 'corbeille', null); });
    return { tickets: tickets, archives: disparus.archives || [], effaces: disparus.effaces || [] };
  }

  // Dans la forme que `fusionnerCategories` attend.
  function colonnesDuPc(brut, projets) {
    if (!brut.tickets_disparus || typeof brut.tickets_disparus !== 'object') return null;
    var colonnes = [];
    projets.forEach(function (p) {
      (Array.isArray(p.colonnes) ? p.colonnes : []).forEach(function (c, rang) {
        if (!c || !c.uuid) return;
        colonnes.push({
          uuid: c.uuid, id: c.id, cible: p.cle, libelle: c.libelle, couleur: c.cle_couleur, famille: c.famille || null,
          terminale: c.terminale === true, ordre: rang, etat: 'active', vers: null, modifie_le: c.modifie_le,
        });
      });
    });
    return { categories: colonnes, effacees: brut.tickets_disparus.colonnes_effacees || [] };
  }

  function memeTicket(a, b) {
    return memeTexte(a, b) && memesReglages(a, b) &&
      ['etat', 'cible', 'cible_nom', 'colonne', 'date_nature', 'date_valeur', 'rappel', 'prioritaire']
        .every(function (c) { return a[c] === b[c]; });
  }

  function memesReglages(a, b) {
    return a.ordre === b.ordre && JSON.stringify(a.partages || []) === JSON.stringify(b.partages || []);
  }

  // Même règle que les notes. Plus récent ici, un ticket prend quand même ce que seul le PC règle.
  function fusionnerTickets(locales, recus) {
    var ici = {};
    locales.forEach(function (t) { ici[t.uuid] = t; });
    var changes = fusionnerNotes(locales, recus.tickets, [], memeTicket);
    recus.tickets.forEach(function (venu) {
      var t = ici[venu.uuid];
      if (!t || typeof venu.modifie_le !== 'string' || venu.modifie_le >= t.modifie_le) return;
      var regle = {
        partages: t.date_nature === 'rdv' ? [] : venu.partages.filter(function (cle) { return cle !== t.cible; }),
        ordre: venu.cible === t.cible && venu.colonne === t.colonne ? venu.ordre : t.ordre,
      };
      if (!memesReglages(t, regle)) changes.push(Object.assign({}, t, regle));
    });
    recus.archives.forEach(function (a) {
      var t = a && ici[a.uuid];
      if (!t || typeof a.modifie_le !== 'string' || a.modifie_le < t.modifie_le) return;
      if (t.etat === 'archivee' && t.modifie_le === a.modifie_le && !aEnvoyer(t)) return;
      changes.push(Object.assign({}, t, { etat: 'archivee', modifie_le: a.modifie_le, transmis_le: a.modifie_le }));
    });
    recus.effaces.forEach(function (uuid) {
      var t = ici[uuid];
      if (!t || (t.etat === 'effacee' && !aEnvoyer(t))) return;
      changes.push(Object.assign({}, t, { etat: 'effacee', transmis_le: t.modifie_le }));
    });
    return changes;
  }

  // Ceux d'ici dont le PC n'a pas la dernière version, et qu'il va remplacer ou retirer de l'écran.
  function perduesTickets(locales, recus) {
    var suites = {};
    fusionnerTickets(locales, recus).forEach(function (t) { suites[t.uuid] = t; });
    return locales.filter(function (t) {
      var suite = suites[t.uuid];
      return suite && aEnvoyer(t) && !aEnvoyer(suite) && !noteVide(t.texte) &&
        (suite.texte !== t.texte || suite.etat === 'archivee' || suite.etat === 'effacee');
    });
  }

  // De quoi retrouver la colonne d'un ticket sans relire la liste à chaque fois.
  function indexColonnes(colonnes) {
    var parUuid = {};
    var premieres = {};
    trierCategories(colonnes).forEach(function (c) {
      parUuid[c.uuid] = c;
      if (c.etat === 'active' && !c.terminale && !premieres[c.cible]) premieres[c.cible] = c;
    });
    return { parUuid: parUuid, premieres: premieres };
  }

  // Là où un ticket se range aujourd'hui, comme au PC. `null` : un rendez-vous à venir.
  function colonneDe(t, index) {
    var c = index.parUuid[t.colonne];
    // Deux supprimées l'une vers l'autre tourneraient en rond.
    for (var pas = 0; c && c.etat === 'supprimee' && pas < 50; pas++) c = index.parUuid[c.vers];
    if (c && (c.etat === 'supprimee' || c.cible !== t.cible)) c = null;
    if (t.date_nature === 'rdv') return c && c.terminale ? c : null;
    return c || index.premieres[t.cible] || null;
  }

  // ---- Le rangement : les mêmes règles pour les colonnes du Backlog et les catégories d'idées ----

  function nomColonne(c) { return c.terminale ? 'Fait' : c.libelle; }
  // Son nom là où l'on ne voit pas sa famille : le même peut servir une fois par famille.
  function nomSitue(c, colonnes) {
    var nom = replierTexte(nomColonne(c));
    return nomColonne(c) + (c.famille && colonnes.some(function (x) {
      return x !== c && x.etat !== 'supprimee' && x.cible === c.cible && replierTexte(nomColonne(x)) === nom;
    }) ? ' · ' + c.famille : '');
  }
  // Un PC d'avant ne donnait que l'hex de ses catégories.
  function teinteColonne(c) {
    return COULEURS[c.terminale ? 'sauge' : c.couleur] || (/^#/.test(c.couleur) ? c.couleur : COULEURS.gris);
  }

  // Les colonnes d'un projet comme on les lit : « Fait » à part, une famille d'un seul tenant, dans
  // l'ordre où les familles apparaissent, « sans famille » en dernier.
  function rangeesColonnes(colonnes, cible) {
    var siennes = trierCategories(colonnes.filter(function (c) { return c.cible === cible && c.etat === 'active'; }));
    var familles = [];
    siennes.forEach(function (c) {
      if (c.terminale) return;
      var nom = c.famille || null;
      var f = familles.filter(function (x) { return x.nom === nom; })[0];
      if (!f) familles.push(f = { nom: nom, colonnes: [] });
      f.colonnes.push(c);
    });
    var sans = familles.filter(function (f) { return f.nom === null; });
    return {
      fait: siennes.filter(function (c) { return c.terminale; })[0] || null,
      familles: familles.filter(function (f) { return f.nom !== null; }).concat(sans),
    };
  }

  // Une famille d'une seule colonne du même nom ne se dit pas deux fois : une ligne vaut pour les deux.
  function confondue(colonnes, famille) {
    return colonnes.length === 1 && replierTexte(colonnes[0].libelle) === replierTexte(famille || '');
  }

  // Les lignes d'un sommaire, famille par famille. Une rangée vide y reste : c'est là qu'on range.
  function lignesRangees(familles, dans) {
    var lignes = [];
    function ligne(c, forme) {
      lignes.push({ cle: 'c:' + c.uuid, libelle: c.libelle, forme: forme, couleur: teinteColonne(c), compte: dans(c) });
    }
    familles.forEach(function (f) {
      if (f.nom === null || confondue(f.colonnes, f.nom)) return f.colonnes.forEach(function (c) { ligne(c, 'colonne'); });
      lignes.push({
        cle: 'f:' + f.nom, libelle: f.nom, forme: 'famille',
        compte: f.colonnes.reduce(function (n, c) { return n + dans(c); }, 0),
      });
      f.colonnes.forEach(function (c) { ligne(c, 'sous'); });
    });
    return lignes;
  }

  // Une ligne du sommaire désigne-t-elle cette colonne, seule ou par sa famille ?
  function designe(choix, c) {
    return choix === 'c:' + c.uuid || (!!c.famille && choix === 'f:' + c.famille);
  }

  // Celle où naît ce qu'on écrit depuis une ligne ouverte : la colonne, ou la première de la famille.
  function colonneDesignee(colonnes, cible, choix) {
    return toutesRangees(colonnes, cible).filter(function (c) { return designe(choix, c); })[0] || null;
  }

  // Sans « Fait », dans l'ordre où elles se lisent.
  function toutesRangees(colonnes, cible) {
    return rangeesColonnes(colonnes, cible).familles.reduce(function (liste, f) { return liste.concat(f.colonnes); }, []);
  }

  function parOrdre(a, b) {
    function rang(t) { return typeof t.ordre === 'number' ? t.ordre : Infinity; }
    return rang(a) !== rang(b) ? rang(a) - rang(b) : (a.modifie_le || '') < (b.modifie_le || '') ? -1 : 1;
  }
  function parDate(a, b) { return (a.date_valeur || '') < (b.date_valeur || '') ? -1 : 1; }
  function plusRecent(a, b) { return (a.modifie_le || '') > (b.modifie_le || '') ? -1 : 1; }

  // ⚠️ Mêmes règles et mêmes mots que la page « Backlog » du PC (`src/pages/backlog/vueBacklog.ts`).
  // Ce que le sommaire ouvre (`choix`) : tout, prioritaires, dates, partages, fait, corbeille,
  // `f:` et un nom de famille, `c:` et l'identifiant d'une colonne.

  // Les tickets d'un projet, triés une fois pour toutes les vues.
  function decoupeTickets(tickets, colonnes, cible) {
    var index = indexColonnes(colonnes);
    var d = { aFaire: [], faits: [], rdv: [], partages: [], jetes: [], parColonne: {} };
    tickets.forEach(function (t) {
      if (t.etat === 'corbeille' && t.cible === cible) d.jetes.push(t);
      if (t.etat !== 'active') return;
      var c = colonneDe(t, index);
      if (c && c.terminale) {
        if (t.cible === cible) d.faits.push(t);
        return;
      }
      // Les rendez-vous de tous les projets se voient ensemble.
      if (t.date_nature === 'rdv') d.rdv.push(t);
      if ((t.partages || []).indexOf(cible) !== -1) d.partages.push(t);
      if (t.cible !== cible) return;
      d.aFaire.push(t);
      // Sans colonne connue ici (projet qui vient d'arriver), il se montre quand même : clé vide.
      var ou = c ? c.uuid : '';
      if (c || t.date_nature !== 'rdv') (d.parColonne[ou] = d.parColonne[ou] || []).push(t);
    });
    Object.keys(d.parColonne).forEach(function (cle) { d.parColonne[cle].sort(parOrdre); });
    d.faits.sort(plusRecent);
    d.jetes.sort(plusRecent);
    d.rdv.sort(parDate);
    d.partages.sort(parOrdre);
    d.echeances = d.aFaire.filter(function (t) { return t.date_nature === 'echeance'; }).sort(parDate);
    d.prioritaires = d.aFaire.filter(function (t) { return t.prioritaire; });
    return d;
  }

  // Le sommaire d'un projet.
  function sommaireBacklog(tickets, colonnes, cible) {
    var d = decoupeTickets(tickets, colonnes, cible);
    var rangees = rangeesColonnes(colonnes, cible);
    var lignes = [];
    function vue(cle, libelle, compte) { lignes.push({ cle: cle, libelle: libelle, forme: 'vue', compte: compte }); }
    vue('tout', 'Tout ce qui est à faire', d.aFaire.length);
    vue('prioritaires', 'Prioritaires', d.prioritaires.length);
    vue('dates', 'Avec une date', d.rdv.length + d.echeances.length);
    if (d.partages.length > 0) vue('partages', 'Partagés avec ce projet', d.partages.length);
    lignes = lignes.concat(lignesRangees(rangees.familles, function (c) { return (d.parColonne[c.uuid] || []).length; }));
    if (rangees.fait) vue('fait', '✓ Fait', d.faits.length);
    if (d.jetes.length > 0) vue('corbeille', 'Corbeille', d.jetes.length);
    return lignes;
  }

  // Combien de tickets restent à faire dans chaque projet.
  function aFaireParProjet(tickets, colonnes) {
    var index = indexColonnes(colonnes);
    var nombres = {};
    tickets.forEach(function (t) {
      var c = t.etat === 'active' ? colonneDe(t, index) : null;
      if (t.etat === 'active' && !(c && c.terminale)) nombres[t.cible] = (nombres[t.cible] || 0) + 1;
    });
    return nombres;
  }

  // Ce qu'une ligne du sommaire montre, en groupes titrés. Un groupe vide n'apparaît pas.
  function groupesBacklog(tickets, colonnes, cible, choix) {
    var d = decoupeTickets(tickets, colonnes, cible);
    var toutes = toutesRangees(colonnes, cible);
    var rangement = /^[cf]:/.test(choix);
    function seul(titre, liste) { return { titre: titre, tickets: liste }; }
    function parColonne(voulues, garder) {
      return voulues.map(function (c) {
        return {
          titre: rangement ? c.libelle : nomSitue(c, toutes), couleur: teinteColonne(c),
          tickets: (d.parColonne[c.uuid] || []).filter(garder),
        };
      });
    }
    function tous() { return true; }
    function prioritaire(t) { return t.prioritaire; }
    function rdvDuProjet(garder) {
      return seul('Rendez-vous', d.rdv.filter(function (t) { return t.cible === cible && garder(t); }));
    }
    function partout(garder) {
      return [rdvDuProjet(garder)].concat(parColonne(toutes, garder), seul('À faire', (d.parColonne[''] || []).filter(garder)));
    }
    var rendu = choix === 'tout' ? partout(tous)
      : choix === 'prioritaires' ? partout(prioritaire)
        : choix === 'dates' ? [seul('Rendez-vous', d.rdv), seul('Échéances', d.echeances)]
          : choix === 'partages' ? [seul('Partagés avec ce projet', d.partages)]
            : choix === 'fait' ? [seul('Fait', d.faits)]
              : choix === 'corbeille' ? [seul('Corbeille', d.jetes)]
                : parColonne(toutes.filter(function (c) { return designe(choix, c); }), tous);
    return rendu.filter(function (g) { return g.tickets.length > 0; });
  }

  // Cherche dans tous les projets. Tous les mots, sans accents. `rangeDe` : sa colonne ; `apres` : ce qui se
  // montre en dernier.
  function chercherParProjet(liste, projets, recherche, rangeDe, apres) {
    var mots = motsDe(recherche);
    return projets.map(function (p) {
      var trouves = [];
      var derniers = [];
      liste.forEach(function (n) {
        if (n.cible !== p.cle) return;
        var c = rangeDe(n);
        var contenu = replierTexte(texteNuRiche(n.texte) + ' ' + p.nom + ' ' + (c ? nomColonne(c) : 'RDV') + ' ' +
          ((c && c.famille) || ''));
        if (!mots.every(function (mot) { return contenu.indexOf(mot) !== -1; })) return;
        (apres(n, c) ? derniers : trouves).push(n);
      });
      return { titre: p.nom, couleur: p.couleur, tickets: trouves.sort(plusRecent).concat(derniers.sort(plusRecent)) };
    }).filter(function (g) { return g.tickets.length > 0; });
  }

  // Terminés compris, en dernier.
  function chercherTickets(tickets, colonnes, projets, recherche) {
    var index = indexColonnes(colonnes);
    return chercherParProjet(tickets.filter(function (t) { return t.etat === 'active'; }), projets, recherche,
      function (t) { return colonneDe(t, index); }, function (t, c) { return !!c && c.terminale; });
  }

  // La première colonne ordinaire, dans l'ordre du tableau. Même choix que le PC.
  function premiereColonne(colonnes, cible) {
    return indexColonnes(colonnes).premieres[cible] || null;
  }

  // Où se pose un ticket neuf.
  function colonneDuNeuf(colonnes, cible, choix) {
    return colonneDesignee(colonnes, cible, choix) || premiereColonne(colonnes, cible);
  }

  // Celle du projet qui porte déjà ce nom dans la même famille, accents et majuscules à part.
  function colonneDuNom(colonnes, nom, famille) {
    function plat(texte) { return replierTexte(nomPropre(texte)); }
    return colonnes.filter(function (c) {
      return c.etat === 'active' && !c.terminale && plat(c.libelle) === plat(nom) && plat(c.famille) === plat(famille);
    })[0] || null;
  }

  // ---- Le rangement des idées (25-12-2026) ----
  //
  // Le même sommaire que le Backlog. Ce qu'il ouvre (`choix`) : tout, epinglees, decote, `f:` et un nom de
  // famille, `c:` et l'identifiant d'une catégorie. Les épinglées d'abord, puis la plus récente.

  // La catégorie de chaque idée, sans relire celles des autres projets.
  function placeurIdees(categories) {
    var parProjet = {};
    categories.forEach(function (c) { (parProjet[c.cible] = parProjet[c.cible] || []).push(c); });
    return function (n) { return categorieDe(n, parProjet[n.cible] || []); };
  }

  function ideesDuProjet(idees, cible, etat) {
    return trierNotes(idees.filter(function (n) { return n.cible === cible && n.etat === etat; }));
  }

  // Une clé vide : un projet dont les catégories ne sont pas encore arrivées ici.
  function parCategorie(idees, categories) {
    var place = placeurIdees(categories);
    var rangees = {};
    idees.forEach(function (n) {
      var c = place(n);
      var ou = c ? c.uuid : '';
      (rangees[ou] = rangees[ou] || []).push(n);
    });
    return rangees;
  }

  function sommaireIdees(idees, categories, cible) {
    var actives = ideesDuProjet(idees, cible, 'active');
    var deCote = ideesDuProjet(idees, cible, 'archivee');
    var epinglees = actives.filter(function (n) { return n.epinglee; });
    var rangees = parCategorie(actives, categories);
    function vue(cle, libelle, liste) { return { cle: cle, libelle: libelle, forme: 'vue', compte: liste.length }; }
    return [vue('tout', 'Toutes les idées', actives)]
      .concat(epinglees.length > 0 ? vue('epinglees', 'Épinglées', epinglees) : [])
      .concat(lignesRangees(rangeesColonnes(categories, cible).familles, function (c) { return (rangees[c.uuid] || []).length; }))
      .concat(deCote.length > 0 ? vue('decote', 'De côté', deCote) : []);
  }

  // Ce qu'une ligne montre, par catégorie. Un groupe vide n'apparaît pas.
  function groupesIdees(idees, categories, cible, choix) {
    var toutes = toutesRangees(categories, cible);
    var rangement = /^[cf]:/.test(choix);
    var rangees = parCategorie(ideesDuProjet(idees, cible, choix === 'decote' ? 'archivee' : 'active')
      .filter(function (n) { return choix !== 'epinglees' || n.epinglee; }), categories);
    var groupes = toutes.filter(function (c) { return !rangement || designe(choix, c); }).map(function (c) {
      return { titre: rangement ? c.libelle : nomSitue(c, toutes), couleur: teinteColonne(c), tickets: rangees[c.uuid] || [] };
    });
    if (!rangement) groupes.push({ titre: 'Vrac', tickets: rangees[''] || [] });
    return groupes.filter(function (g) { return g.tickets.length > 0; });
  }

  // De côté comprises, en dernier.
  function chercherIdees(idees, categories, projets, recherche) {
    var place = placeurIdees(categories);
    return chercherParProjet(idees.filter(function (n) { return n.etat === 'active' || n.etat === 'archivee'; }), projets, recherche,
      function (n) { return place(n) || { libelle: '' }; }, function (n) { return n.etat === 'archivee'; });
  }

  // Ce qui change quand un ticket prend cette date (`''` : aucune), avec une heure ou non. Une heure en
  // fait un rendez-vous : il quitte sa colonne, sauf honoré, et n'est ni prioritaire ni partagé.
  function daterTicket(t, jour, heure, fait) {
    if (jour && heure) {
      return {
        date_nature: 'rdv', date_valeur: jour + ' ' + heure, colonne: fait ? t.colonne : null,
        prioritaire: false, partages: [],
      };
    }
    return { date_nature: jour ? 'echeance' : null, date_valeur: jour || null };
  }

  // La date d'un ticket, et s'il est en retard : une échéance le lendemain, un rendez-vous une fois
  // l'heure passée. Même règle que le PC (`socle/dates.ts`).
  function badgeTicket(t, fait, maintenant) {
    if (!t.date_nature || !t.date_valeur) return null;
    var rdv = t.date_nature === 'rdv';
    var instant = horodatage(maintenant).slice(0, 16);
    return {
      texte: rdv ? horodatageFr(t.date_valeur) : dateFr(t.date_valeur),
      enRetard: !fait && (rdv ? instant > t.date_valeur : instant.slice(0, 10) > t.date_valeur),
    };
  }

  // ---- « Aujourd'hui » (25-12-2026) ----

  var JOURS_FR = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  // Jusqu'où va « À venir ».
  var JOURS_A_VENIR = 14;

  // De combien de jours une date est devant nous. ⚠️ Compté sur le calendrier, à midi : entre deux minuits,
  // un changement d'heure ferait 23 ou 25 heures.
  function joursAvant(iso, maintenant) {
    var visee = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12);
    var ici = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate(), 12);
    return Math.round((visee - ici) / 86400000);
  }

  // La date d'un ticket en mots : « Demain à 10:30 », « Mardi 29 » dans la semaine, « Mardi 5 janvier » plus
  // loin. L'année, quand elle ne va plus de soi.
  function dateEnMots(t, maintenant) {
    var iso = t.date_valeur.slice(0, 10);
    var ecart = joursAvant(iso, maintenant);
    var d = new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
    var jour = JOURS_FR[d.getDay()] + ' ' + (d.getDate() === 1 ? '1er' : d.getDate()) +
      (Math.abs(ecart) < 7 ? '' : ' ' + MOIS_FR[d.getMonth()]) + (Math.abs(ecart) > 300 ? ' ' + d.getFullYear() : '');
    var mots = ecart === 0 ? 'Aujourd\'hui' : ecart === 1 ? 'Demain' : ecart === -1 ? 'Hier' : jour[0].toUpperCase() + jour.slice(1);
    return mots + (t.date_nature === 'rdv' ? ' à ' + t.date_valeur.slice(11, 16) : '');
  }

  // Ce que montre « Aujourd'hui ». Un ticket fait ou jeté n'y est pas, et aucun n'y est deux fois : la date
  // passe avant le rappel. Un rendez-vous de ce matin reste dans « aujourd'hui », en rouge.
  function pageDuJour(tickets, colonnes, projets, maintenant) {
    var index = indexColonnes(colonnes);
    var jour = dateISO(maintenant);
    var page = { aujourdhui: [], retard: [], venir: [], rappels: [] };
    var rappels = [];
    var futurs = [];
    tickets.forEach(function (t) {
      var c = t.etat === 'active' ? colonneDe(t, index) : null;
      if (t.etat !== 'active' || (c && c.terminale)) return;
      var date = t.date_nature && t.date_valeur ? t.date_valeur.slice(0, 10) : '';
      if (date === jour) page.aujourdhui.push(t);
      else if (date && date < jour) page.retard.push(t);
      else if (date) futurs.push(t);
      else if (t.rappel) rappels.push(t);
    });
    // La prochaine date se montre toujours, même lointaine : sans elle, on croirait qu'il n'y en a pas.
    futurs.sort(parDate).forEach(function (t, rang) {
      if (rang === 0 || joursAvant(t.date_valeur.slice(0, 10), maintenant) <= JOURS_A_VENIR) page.venir.push(t);
      else if (t.rappel) rappels.push(t);
    });
    // Les rendez-vous d'abord, à leur heure ; ce qui est pour la journée ensuite.
    page.aujourdhui.sort(function (a, b) {
      return a.date_nature !== b.date_nature ? (a.date_nature === 'rdv' ? -1 : 1) : parDate(a, b);
    });
    page.retard.sort(function (a, b) { return parDate(b, a); });

    function rangDe(t) {
      var c = colonneDe(t, index);
      return !c ? -1 : typeof c.ordre === 'number' ? c.ordre : Infinity;
    }
    var noms = projets.map(function (p) { return p.cle; });
    rappels.forEach(function (t) { if (noms.indexOf(t.cible) === -1) noms.push(t.cible); });
    page.rappels = noms.map(function (cle) {
      var siens = rappels.filter(function (t) { return t.cible === cle; });
      var projet = projets.filter(function (p) { return p.cle === cle; })[0];
      return {
        titre: projet ? projet.nom : (siens[0] && siens[0].cible_nom) || 'Sans projet',
        couleur: projet && projet.couleur,
        tickets: siens.sort(function (a, b) { return rangDe(a) !== rangDe(b) ? rangDe(a) - rangDe(b) : parOrdre(a, b); }),
      };
    }).filter(function (g) { return g.tickets.length > 0; });
    return page;
  }

  // ---- Chercher partout (25-12-2026) ----

  function motsDe(recherche) {
    return replierTexte(recherche).split(/\s+/).filter(Boolean);
  }

  // Un texte ne se replie qu'une fois : le refaire à chaque lettre tapée se sentirait. Un objet corrigé est un
  // objet neuf, sa copie d'avant s'oublie avec lui.
  var REPLIS = new WeakMap();
  function texteReplie(n) {
    if (!REPLIS.has(n)) {
      var liens = (n.liens || []).map(function (l) { return (l.libelle || '') + ' ' + (l.url || ''); }).join(' ');
      REPLIS.set(n, replierTexte(texteNuRiche(n.texte) + '\n' + liens));
    }
    return REPLIS.get(n);
  }

  // Tickets, idées et notes, de tous les projets. `quoi` : { tickets, idees, notes, colonnes, categories }.
  // Dans chaque sorte : ce qui porte tous les mots dans son titre, puis le reste, puis ce qui est fait, mis de
  // côté ou archivé ; le plus récent d'abord. La corbeille ne se cherche pas.
  function chercherPartout(quoi, recherche) {
    var mots = motsDe(recherche);
    var index = indexColonnes(quoi.colonnes);
    function trouver(liste, ou, range) {
      var trouves = [];
      liste.forEach(function (n) {
        if (n.etat !== 'active' && n.etat !== 'archivee') return;
        var place = ou(n);
        var contenu = texteReplie(n) + '\n' + replierTexte((n.cible_nom || '') + ' ' + place);
        if (!mots.every(function (mot) { return contenu.indexOf(mot) !== -1; })) return;
        var titre = replierTexte(apercuCarte(n.texte).titre);
        var rang = range(n) ? 2 : mots.every(function (mot) { return titre.indexOf(mot) !== -1; }) ? 0 : 1;
        trouves.push({ n: n, rang: rang });
      });
      return trouves.sort(function (a, b) { return a.rang !== b.rang ? a.rang - b.rang : plusRecent(a.n, b.n); })
        .map(function (t) { return t.n; });
    }
    function deCote(n) { return n.etat === 'archivee'; }
    var place = placeurIdees(quoi.categories);
    return {
      // Un ticket archivé au PC ne se voit nulle part au téléphone.
      tickets: trouver(quoi.tickets.filter(function (t) { return t.etat === 'active'; }), function (t) {
        var c = colonneDe(t, index);
        return c ? nomColonne(c) + ' ' + (c.famille || '') : 'RDV rendez-vous';
      }, function (t) {
        var c = colonneDe(t, index);
        return !!c && c.terminale;
      }),
      idees: trouver(quoi.idees, function (n) {
        var c = place(n);
        return c ? c.libelle + ' ' + (c.famille || '') : '';
      }, deCote),
      notes: trouver(quoi.notes, function () { return ''; }, deCote),
    };
  }

  // Ce que montre la carte d'une chose trouvée : son début, ou le passage où est le mot quand il est plus loin.
  function apercuTrouve(texte, recherche) {
    var apercu = apercuCarte(texte);
    var lignes = lignesParlantes(texte);
    var visible = replierTexte(lignes.slice(0, 4).map(function (l) { return l.slice(0, 100); }).join('\n'));
    var caches = motsDe(recherche).filter(function (mot) { return visible.indexOf(mot) === -1; });
    for (var i = 0; caches.length > 0 && i < lignes.length; i++) {
      var ligne = replierTexte(lignes[i]);
      var ici = caches.filter(function (mot) { return ligne.indexOf(mot) !== -1; })[0];
      if (!ici) continue;
      var ou = ligne.indexOf(ici);
      var debut = ou > 60 ? lignes[i].lastIndexOf(' ', ou - 30) + 1 : 0;
      return { titre: apercu.titre, suite: '… ' + [lignes[i].slice(debut)].concat(lignes.slice(i + 1, i + 4)).join('\n') };
    }
    return apercu;
  }

  // ---- Un texte partagé depuis une autre appli (25-12-2026) ----

  // Titre, texte et adresse en un seul texte de note, sans rien redire. ⚠️ Sur Android, l'adresse arrive dans le
  // texte, parfois dans le titre, et le champ « adresse » reste vide.
  function texteDuPartage(p) {
    function propre(v) { return String(v || '').replace(/\r\n?/g, '\n').trim(); }
    var titre = propre(p.titre).replace(/\s*\n\s*/g, ' ');
    var texte = propre(p.texte);
    var adresse = propre(p.adresse);
    if (texte.indexOf(titre) !== -1) titre = '';
    if (texte.indexOf(adresse) !== -1 || titre.indexOf(adresse) !== -1) adresse = '';
    return pucerRiche([titre, texte, adresse].filter(Boolean).join('\n'));
  }

  // Les projets de ces notes, avec leur nombre : le nom dans l'ordre, « Sans projet » à la fin.
  function projetsDe(notes) {
    var vus = {};
    notes.forEach(function (n) {
      var cle = n.cible || 'sans';
      if (!vus[cle]) vus[cle] = { cle: cle, nom: n.cible ? n.cible_nom || '' : 'Sans projet', compte: 0 };
      vus[cle].compte += 1;
    });
    return Object.keys(vus).map(function (cle) { return vus[cle]; }).sort(function (a, b) {
      return a.cle === 'sans' ? 1 : b.cle === 'sans' ? -1 : a.nom.localeCompare(b.nom, 'fr');
    });
  }

  // Les épinglées, puis les dernières modifiées.
  function trierNotes(notes) {
    function rang(n) { return (n.modifie_le || '') + '|' + (n.cree_le || ''); }
    return notes.slice().sort(function (a, b) {
      if (!!a.epinglee !== !!b.epinglee) return a.epinglee ? -1 : 1;
      return rang(a) < rang(b) ? 1 : rang(a) > rang(b) ? -1 : 0;
    });
  }

  // Tous les mots cherchés, dans n'importe quel ordre, projet compris. `filtre` : `null` tous
  // les projets, 'sans' les notes sans projet, sinon la clé d'un projet.
  function repartirNotes(notes, filtre, recherche) {
    var mots = replierTexte(recherche).split(/\s+/).filter(Boolean);
    var vues = { active: [], archivee: [] };
    notes.forEach(function (n) {
      if (!vues[n.etat]) return;
      if (filtre !== null && (filtre === 'sans' ? !!n.cible : n.cible !== filtre)) return;
      var contenu = mots.length ? replierTexte(texteNuRiche(n.texte) + ' ' + (n.cible_nom || '')) : '';
      if (mots.every(function (mot) { return contenu.indexOf(mot) !== -1; })) vues[n.etat].push(n);
    });
    return vues;
  }

  // Ce que montre une carte : la première ligne, puis les suivantes.
  function apercuCarte(texte) {
    var lignes = lignesParlantes(texte);
    return { titre: lignes[0] || '', suite: lignes.slice(1, 9).join('\n') };
  }

  // Une note libre en titre et description, pour la fiche d'un ticket ou d'une idée. Même règle
  // que sur le PC (`vueNotes.ts`) : la première ligne, puis le reste avec sa mise en forme. Une
  // première ligne interminable est coupée au mot, et la description garde alors tout le texte.
  function decouperNote(texte) {
    var lignes = String(texte || '').replace(/\r\n?/g, '\n').split('\n');
    var premiere = lignes.findIndex(function (l) { return !noteVide(l); });
    if (premiere === -1) return { titre: '', description: '' };
    var titre = texteNuRiche(lignes[premiere]).replace(/^\s*[•◦▪]\s*/, '').trim();
    if (titre.length > 120) {
      var coupe = titre.slice(0, 80).replace(/[\uD800-\uDBFF]$/, '');
      var espace = coupe.lastIndexOf(' ');
      return {
        titre: (espace > 40 ? coupe.slice(0, espace) : coupe) + '…',
        description: String(texte).trim(),
      };
    }
    return {
      titre: titre,
      description: lignes.slice(premiere + 1).join('\n').replace(/^\n+/, '').replace(/\s+$/, ''),
    };
  }

  // Ce que la reconnaissance vocale a compris jusqu'ici. ⚠️ Chrome sur Android rend des
  // résultats qui se RÉPÈTENT (« bonjour », puis « bonjour à tous ») : celui qui prolonge le
  // précédent le remplace, sinon chaque phrase s'écrirait deux ou trois fois.
  function texteDicte(resultats) {
    var dits = [];
    function prolonge(dit, avant) {
      return dit.toLowerCase().indexOf(avant.toLowerCase()) === 0;
    }
    for (var i = 0; i < resultats.length; i++) {
      var dit = String(resultats[i][0].transcript || '').trim();
      if (dit === '') continue;
      if (dits.length > 1 && prolonge(dit, dits.join(' '))) dits = [dit];
      else if (dits.length > 0 && prolonge(dit, dits[dits.length - 1])) dits[dits.length - 1] = dit;
      else dits.push(dit);
    }
    return dits.join(' ');
  }

  // Le texte dicté s'ajoute à la fin de la note.
  function ajouterDicte(texte, dit) {
    var debut = String(texte || '').replace(/\s+$/, '');
    if (dit === '') return texte;
    var phrase = /(^|[.!?…\n])$/.test(debut) ? dit.charAt(0).toUpperCase() + dit.slice(1) : dit;
    return debut === '' ? phrase : debut + ' ' + phrase;
  }

  // ---- La liaison avec le PC (23-12-2026) ----
  //
  // Un relais Google privé porte les échanges. Son adresse et sa clé arrivent dans
  // UN code, collé une seule fois.
  // ⚠️ **Ce fichier est PUBLIC** : jamais d'adresse, de clé ni de code ici, même en exemple.
  var PREFIXE_LIAISON = 'RELAIS-COCKPIT-1:';

  function parseCodeLiaison(texte) {
    var brut = String(texte == null ? '' : texte).replace(/\s+/g, '');
    if (brut.indexOf(PREFIXE_LIAISON) !== 0) {
      return { ok: false, erreur: "Ce n'est pas un code de liaison du Cockpit (il commence par " + PREFIXE_LIAISON + ').' };
    }
    var abime = { ok: false, erreur: 'Code de liaison abîmé : recopie-le en entier.' };
    var lu;
    try {
      var b64 = brut.slice(PREFIXE_LIAISON.length).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
      while (b64.length % 4) b64 += '=';
      lu = JSON.parse(atob(b64));
    } catch (e) {
      return abime;
    }
    // L'adresse ne peut être QUE celle d'une application Web Google : un code trafiqué ne
    // doit pas pouvoir envoyer les notes ailleurs.
    if (!lu || typeof lu.url !== 'string' ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(lu.url)) return abime;
    if (typeof lu.cle !== 'string' || !/^[0-9a-f]{64}$/.test(lu.cle)) return abime;
    return { ok: true, url: lu.url, cle: lu.cle };
  }

  // ---- Notes typées : la fiche (SPEC notes typées §4.2-§4.3) ----
  //
  // La « fiche » est l'état du formulaire Ticket ou Idée sur le téléphone. Sa validation
  // reprend LES INVARIANTS DU COCKPIT (un rendez-vous exige date et heure, un titre ne
  // peut pas être vide…) : ce qui serait refusé à l'injection est refusé dès la saisie.
  // La cohérence FINE (la colonne existe-t-elle encore ?) reste au PC : le choix du
  // téléphone n'est qu'une pré-sélection (D3).

  function ficheVierge() {
    return {
      titre: '',
      description: '',
      // Ticket : une colonne du projet OU un rendez-vous (jamais les deux).
      colonne_id: null,
      colonne_libelle: '',
      rdv: false,
      date_valeur: '', // AAAA-MM-JJ — échéance (facultative) ou jour du rendez-vous
      heure: '', // HH:MM — rendez-vous seulement
      rappel_home: false,
      position: 'bas',
      liens: [],
      // Idée.
      categorie_id: null,
      categorie_libelle: '',
      maturite: 'brut',
      coup_de_coeur: false,
    };
  }

  // Replie une heure tapée à la main sur la forme 'HH:MM' du contrat, ou rend '' si elle
  // n'a aucun sens (audit du 07-08-2026). Le pavé numérique d'un téléphone n'offre pas
  // toujours de « : » : exiger la forme stricte rendait le rendez-vous insaisissable.
  // Sont acceptés : « 9:30 », « 0930 », « 9h30 », « 9 h 30 », « 930 », « 9 » (→ 09:00).
  function heureNormalisee(brut) {
    var chiffres = String(brut == null ? '' : brut).replace(/\D/g, '');
    if (chiffres.length === 0 || chiffres.length > 4) return '';
    var heures;
    var minutes;
    if (chiffres.length <= 2) {
      heures = Number(chiffres);
      minutes = 0;
    } else {
      // 3 chiffres : « 930 » = 9 h 30. 4 chiffres : « 0930 ».
      heures = Number(chiffres.slice(0, chiffres.length - 2));
      minutes = Number(chiffres.slice(-2));
    }
    if (heures > 23 || minutes > 59) return '';
    return deux(heures) + ':' + deux(minutes);
  }

  // 'HH:MM' réel — saisie d'heure maison (jamais le sélecteur système), même esprit que
  // le mini-calendrier. Tolérante à la FORME depuis l'audit : c'est `heureNormalisee` qui
  // dit si l'heure a un sens, et la charge JSON reçoit toujours 'HH:MM'.
  function heureValide(h) {
    return heureNormalisee(h) !== '';
  }

  // Les liens nettoyés : une URL vide est un lien qui n'existe pas (comme au Cockpit).
  function liensPropres(liens) {
    return (liens || [])
      .map(function (l) {
        return {
          libelle: String((l && l.libelle) || '').trim(),
          url: String((l && l.url) || '').trim(),
        };
      })
      .filter(function (l) {
        return l.url !== '';
      });
  }

  // `null` = fiche valide, sinon le message de refus — les mots du Cockpit.
  function validerFicheTicket(f) {
    if (!String(f.titre || '').trim()) return 'Le titre du ticket ne peut pas être vide.';
    if (f.rdv === true) {
      if (!dateValide(f.date_valeur || '') || !heureValide(f.heure || '')) {
        return 'Un rendez-vous exige une date et une heure.';
      }
      return null;
    }
    if (typeof f.colonne_id !== 'number') return 'Choisis une colonne, ou « Rendez-vous ».';
    if (f.date_valeur && !dateValide(f.date_valeur)) return 'Échéance invalide.';
    return null;
  }

  function validerFicheIdee(f) {
    if (!String(f.titre || '').trim()) return "Le titre de l'idée ne peut pas être vide.";
    if (typeof f.categorie_id !== 'number') return 'Choisis une catégorie.';
    return null;
  }

  // La charge d'un ticket, conforme au contrat (§3.1). À appeler sur une fiche VALIDE.
  function chargeTicket(f) {
    var rdv = f.rdv === true;
    return {
      titre: String(f.titre || '').trim(),
      description: String(f.description || '').trim(),
      colonne_id: rdv ? null : f.colonne_id,
      colonne_libelle: rdv ? '' : String(f.colonne_libelle || ''),
      date_nature: rdv ? 'rdv' : f.date_valeur ? 'echeance' : null,
      // L'heure est REPLIÉE sur 'HH:MM' ici : le contrat ne voit jamais « 9h30 ».
      date_valeur: rdv ? f.date_valeur + ' ' + heureNormalisee(f.heure) : f.date_valeur || null,
      rappel_home: f.rappel_home === true,
      position: f.position === 'haut' ? 'haut' : 'bas',
      liens: liensPropres(f.liens),
    };
  }

  function chargeIdee(f) {
    return {
      titre: String(f.titre || '').trim(),
      description: String(f.description || '').trim(),
      categorie_id: f.categorie_id,
      categorie_libelle: String(f.categorie_libelle || ''),
      maturite: f.maturite === 'creuser' || f.maturite === 'mure' ? f.maturite : 'brut',
      coup_de_coeur: f.coup_de_coeur === true,
      position: f.position === 'haut' ? 'haut' : 'bas',
      liens: liensPropres(f.liens),
    };
  }

  // L'inverse : rouvrir le BON formulaire d'une note typée de la file (§4.4), charge
  // pré-remplie. Tolérante — une charge bancale rend une fiche vierge, jamais une erreur.
  function ficheDepuisCharge(genre, charge) {
    var f = ficheVierge();
    if (!charge || typeof charge !== 'object') return f;
    f.titre = String(charge.titre || '');
    f.description = String(charge.description || '');
    f.position = charge.position === 'haut' ? 'haut' : 'bas';
    f.liens = liensPropres(charge.liens).map(function (l) {
      return { libelle: l.libelle, url: l.url };
    });
    if (genre === 'ticket') {
      f.rappel_home = charge.rappel_home === true;
      if (charge.date_nature === 'rdv') {
        f.rdv = true;
        var valeur = String(charge.date_valeur || '');
        f.date_valeur = valeur.slice(0, 10);
        f.heure = valeur.length >= 16 ? valeur.slice(11, 16) : '';
      } else {
        f.colonne_id = typeof charge.colonne_id === 'number' ? charge.colonne_id : null;
        f.colonne_libelle = String(charge.colonne_libelle || '');
        if (charge.date_nature === 'echeance') f.date_valeur = String(charge.date_valeur || '');
      }
    } else {
      f.categorie_id = typeof charge.categorie_id === 'number' ? charge.categorie_id : null;
      f.categorie_libelle = String(charge.categorie_libelle || '');
      f.maturite =
        charge.maturite === 'creuser' || charge.maturite === 'mure' ? charge.maturite : 'brut';
      f.coup_de_coeur = charge.coup_de_coeur === true;
    }
    return f;
  }

  // Le texte APLATI d'une note typée (D13) : titre, description, puis les liens un par
  // ligne. C'est la charge utile universelle — cartes, Copier, miroir disque et recherche
  // du Cockpit vivent dessus, et rien n'est perdu même si la charge se perdait.
  function texteDe(f) {
    var lignes = [String(f.titre || '').trim()];
    var description = String(f.description || '').trim();
    if (description !== '') {
      lignes.push('');
      lignes.push(description);
    }
    var liens = liensPropres(f.liens);
    if (liens.length > 0) {
      lignes.push('');
      liens.forEach(function (l) {
        lignes.push(l.libelle !== '' ? l.libelle + ' — ' + l.url : l.url);
      });
    }
    return lignes.join('\n');
  }

  // ---- Notes typées : ce que le référentiel permet (§4.6) ----

  // Colonnes qu'un ticket peut viser : celles du projet, pseudo-colonne RDV exclue. Un
  // `backlogs.json` d'AVANT la tranche n'a pas d'ids de colonnes → liste vide, et c'est le
  // signal « repousse les référentiels depuis le PC » (D10).
  function colonnesCiblables(projetBacklog) {
    if (!projetBacklog || !Array.isArray(projetBacklog.colonnes)) return [];
    return projetBacklog.colonnes.filter(function (c) {
      return !!c && c.systeme !== true && typeof c.id === 'number';
    });
  }

  // Catégories d'idées d'un projet : `null` = référentiel d'avant la tranche (repousser),
  // `[]` = projet sans catégorie (les créer sur le PC), sinon la liste, idées comprises.
  function categoriesDe(projetBacklog) {
    if (!projetBacklog || !Array.isArray(projetBacklog.categories)) return null;
    return projetBacklog.categories;
  }

  // ---- Le corps d'une note ----

  // Les lignes qui « disent quelque chose » : ni vides, ni un trait, ni une puce toute
  // seule — et **débarrassées de leurs marqueurs de style** (15-08-2026, quand la note est
  // devenue riche elle aussi) : un titre de liste qui afficherait « **gras** » serait laid
  // et faux. La puce, elle, reste : elle se lit très bien.
  function lignesParlantes(texte) {
    return texteNuRiche(texte)
      .split('\n')
      .map(function (l) { return l.trim(); })
      .filter(function (l) {
        if (l === '' || l === '—' || estSeparateur(l)) return false;
        // « • » seul, « ◦ » seul… : une puce sans texte ne dit rien.
        return GLYPHES_RICHES.indexOf(l) === -1;
      });
  }

  function estSeparateur(ligne) {
    return /^-{8,}$/.test(String(ligne).trim());
  }

  // Une note vide est refusée (§5.2) : ni texte, ni séparateurs seuls — ni, depuis que la
  // note accepte les puces, une liste de puces toutes vides.
  function noteVide(texte) {
    return lignesParlantes(texte).length === 0;
  }

  // ---- Texte riche des descriptions (15-08-2026, complété le même jour) ----
  //
  // Le Cockpit écrit dans la description d'un ticket ou d'une idée des puces à SIX niveaux,
  // du gras, de l'italique, du surlignage rouge et des traits de séparation — toujours en
  // TEXTE BRUT, avec des marqueurs de deux caractères. Le téléphone les LISAIT depuis ce
  // matin ; il les ÉCRIT désormais aussi (demande de Julien : « n'est-ce pas possible de
  // créer un ticket sur le téléphone avec les puces, le gras, l'italique ? »).
  //
  // ⚠️ **C'est un PORTAGE de `src/pages/projet/texteRiche.ts`, pas une variante.** Mêmes
  // marqueurs, mêmes règles, mêmes noms de fonctions à un suffixe près. Les faire diverger,
  // c'est écrire d'un côté ce que l'autre ne saura pas relire. Il n'y a pas de moyen de
  // partager le code : la PWA est du JavaScript nu, sans build ni dépendance, et c'est
  // exactement ce qui la rend increvable. Le prix est cette copie, tenue par les tests des
  // deux côtés (`banc_texte_riche.cjs` ici, `mobile/tests.html` là).
  //
  // ⚠️ La SAISIE LIBRE (l'écran « Note ») reste du texte simple, séparateur compris : elle
  // finit dans un fichier sur le disque, que Julien lit tel quel.

  var PUCES_RICHES = ['• ', '  ◦ ', '    ▪ ', '      • ', '        ◦ ', '          ▪ '];
  var NIVEAUX_RICHES = PUCES_RICHES.length;
  var GLYPHES_RICHES = ['\u2022', '\u25e6', '\u25aa'];
  // Ordre d'imbrication à l'écriture : du plus extérieur au plus intérieur.
  var STYLES_RICHES = ['surligne', 'gras', 'italique'];
  var MARQUEURS_RICHES = { surligne: '==', gras: '**', italique: '__' };
  var BALISES_RICHES = { surligne: 'mark', gras: 'strong', italique: 'em' };
  // Ce qui fait un mot, quand on applique un style sans rien avoir sélectionné.
  var LETTRE_RICHE = /[\p{L}\p{N}'’-]/u;

  function echapperHtml(texte) {
    return String(texte)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function niveauPuceRiche(ligne) {
    for (var n = NIVEAUX_RICHES - 1; n >= 0; n--) {
      // Une puce vide en fin de texte perd son espace à l'enregistrement : « • » seul en est encore une.
      if (ligne.indexOf(PUCES_RICHES[n]) === 0 || ligne === PUCES_RICHES[n].trimEnd()) return n;
    }
    return -1;
  }

  function marqueVide() {
    return { gras: false, italique: false, surligne: false };
  }

  function memeMarque(a, b) {
    return a.gras === b.gras && a.italique === b.italique && a.surligne === b.surligne;
  }

  function copierMarque(m) {
    return { gras: m.gras, italique: m.italique, surligne: m.surligne };
  }

  /** Contenu balisé → caractères nus et le style de chacun. */
  function deplierRiche(contenu) {
    contenu = String(contenu == null ? '' : contenu);
    var plat = '';
    var marques = [];
    var ouverts = [];
    var i = 0;
    while (i < contenu.length) {
      var deux = contenu.slice(i, i + 2);
      var style = null;
      for (var k = 0; k < STYLES_RICHES.length; k++) {
        if (MARQUEURS_RICHES[STYLES_RICHES[k]] === deux) { style = STYLES_RICHES[k]; break; }
      }
      if (style !== null) {
        if (ouverts.length && ouverts[ouverts.length - 1] === style) {
          ouverts.pop();
          i += 2;
          continue;
        }
        if (ouverts.indexOf(style) === -1 && contenu.indexOf(MARQUEURS_RICHES[style], i + 2) !== -1) {
          ouverts.push(style);
          i += 2;
          continue;
        }
        // Marqueur qui ne ferme rien et n'ouvre rien : il vaut pour lui-même.
      }
      plat += contenu.charAt(i);
      marques.push({
        gras: ouverts.indexOf('gras') !== -1,
        italique: ouverts.indexOf('italique') !== -1,
        surligne: ouverts.indexOf('surligne') !== -1,
      });
      i += 1;
    }
    return { plat: plat, marques: marques };
  }

  /** Caractères nus et leur style → contenu balisé, imbrication toujours canonique. */
  function replierRiche(plat, marques) {
    var sortie = '';
    var ouverts = [];
    for (var i = 0; i < plat.length; i++) {
      var marque = marques[i] || marqueVide();
      var cible = STYLES_RICHES.filter(function (s) { return marque[s]; });
      var commun = 0;
      while (commun < ouverts.length && commun < cible.length && ouverts[commun] === cible[commun]) {
        commun += 1;
      }
      while (ouverts.length > commun) sortie += MARQUEURS_RICHES[ouverts.pop()];
      for (var k = commun; k < cible.length; k++) {
        ouverts.push(cible[k]);
        sortie += MARQUEURS_RICHES[cible[k]];
      }
      sortie += plat.charAt(i);
    }
    while (ouverts.length) sortie += MARQUEURS_RICHES[ouverts.pop()];
    return sortie;
  }

  /** Découpe des caractères marqués en morceaux de style homogène. */
  function morceauxRiches(plat, marques) {
    var sortie = [];
    for (var i = 0; i < plat.length; i++) {
      var marque = marques[i] || marqueVide();
      var dernier = sortie[sortie.length - 1];
      if (dernier && memeMarque(dernier, marque)) dernier.texte += plat.charAt(i);
      else {
        var morceau = copierMarque(marque);
        morceau.texte = plat.charAt(i);
        sortie.push(morceau);
      }
    }
    return sortie;
  }

  /** Texte stocké → modèle. Un texte vide donne UNE ligne vide, jamais zéro. */
  function lireModeleRiche(texte) {
    return String(texte == null ? '' : texte).split('\n').map(function (ligne) {
      if (estSeparateur(ligne)) return { type: 'trait' };
      var niveau = niveauPuceRiche(ligne);
      var contenu = niveau === -1 ? ligne : ligne.slice(PUCES_RICHES[niveau].length);
      var deplie = deplierRiche(contenu);
      return { type: 'texte', niveau: niveau, plat: deplie.plat, marques: deplie.marques };
    });
  }

  /** Modèle → texte stocké. */
  function ecrireModeleRiche(lignes) {
    return lignes
      .map(function (l) {
        if (l.type === 'trait') return SEPARATEUR;
        return (l.niveau === -1 ? '' : PUCES_RICHES[l.niveau]) + replierRiche(l.plat, l.marques);
      })
      .join('\n');
  }

  /** Le texte nu d'une ligne : sans marqueur de style, puce comprise. */
  function ligneNueRiche(l) {
    if (l.type === 'trait') return SEPARATEUR;
    return (l.niveau === -1 ? '' : PUCES_RICHES[l.niveau]) + l.plat;
  }

  /** Le texte débarrassé de ses marqueurs de style (pour un EXTRAIT). */
  function texteNuRiche(texte) {
    return lireModeleRiche(texte)
      .map(function (l) { return l.type === 'trait' ? '—' : ligneNueRiche(l); })
      .join('\n');
  }

  /**
   * Une description rendue en HTML sûr : tout est échappé, seules nos propres balises sont
   * ouvertes. Construit SUR LE MODÈLE — un seul analyseur, qui ne peut pas diverger de
   * celui qui écrit.
   */
  function htmlTexteRiche(texte) {
    var lignes = lireModeleRiche(texte);
    var sortie = '';
    var profondeur = 0;
    function fermerJusqua(cible) {
      while (profondeur > cible) { sortie += '</ul>'; profondeur -= 1; }
    }
    for (var i = 0; i < lignes.length; i++) {
      var ligne = lignes[i];
      if (ligne.type === 'trait') {
        fermerJusqua(0);
        sortie += '<hr class="tr-trait">';
        continue;
      }
      var parts = morceauxRiches(ligne.plat, ligne.marques);
      var dedans = '';
      if (parts.length === 0) {
        // Un bloc sans texte n'est ni visible ni atteignable au doigt : il lui faut un
        // `<br>`. Vrai en lecture comme en édition — un seul chemin, donc pas de piège.
        dedans = '<br>';
      } else {
        for (var k = 0; k < parts.length; k++) {
          var part = parts[k];
          var morceau = echapperHtml(part.texte);
          // Du plus intérieur au plus extérieur : l'ordre est celui de STYLES_RICHES.
          if (part.italique) morceau = '<em>' + morceau + '</em>';
          if (part.gras) morceau = '<strong>' + morceau + '</strong>';
          if (part.surligne) morceau = '<mark>' + morceau + '</mark>';
          dedans += morceau;
        }
      }
      if (ligne.niveau === -1) {
        fermerJusqua(0);
        sortie += '<p class="tr-p">' + dedans + '</p>';
        continue;
      }
      var vise = Math.min(ligne.niveau, NIVEAUX_RICHES - 1) + 1;
      fermerJusqua(vise);
      while (profondeur < vise) { sortie += '<ul class="tr-liste">'; profondeur += 1; }
      sortie += '<li class="tr-item">' + dedans + '</li>';
    }
    fermerJusqua(0);
    return sortie;
  }

  // ---- Les gestes, sur le modèle (fonctions pures) ----
  //
  // Une position se dit `{ ligne, plat }` : le rang de la ligne, et le rang du caractère
  // DANS LE TEXTE NU de cette ligne. Jamais un décalage de chaîne — couper une ligne au
  // milieu d'un gras déplace les marqueurs, et un décalage de chaîne tomberait à côté.
  // Un « état » est `{ lignes, debut, fin }`.

  function copierLigneRiche(l) {
    if (l.type === 'trait') return { type: 'trait' };
    return { type: 'texte', niveau: l.niveau, plat: l.plat, marques: l.marques.map(copierMarque) };
  }

  function copierLignesRiches(lignes) {
    return lignes.map(copierLigneRiche);
  }

  function longueurRiche(l) {
    return l.type === 'trait' ? 0 : l.plat.length;
  }

  function ligneVideRiche(niveau) {
    return { type: 'texte', niveau: niveau, plat: '', marques: [] };
  }

  function niveauDeRiche(ligne) {
    return ligne && ligne.type === 'texte' ? ligne.niveau : -1;
  }

  /** Les sous-puces suivent leur mère : après `rang`, celles plus profondes que `plancher` bougent de `cran`. */
  function entrainerRiche(lignes, rang, plancher, cran) {
    for (var i = rang + 1; niveauDeRiche(lignes[i]) > plancher; i++) {
      lignes[i].niveau = Math.max(0, Math.min(NIVEAUX_RICHES - 1, lignes[i].niveau + cran));
    }
  }

  function bornerRiche(lignes, position) {
    var ligne = Math.max(0, Math.min(lignes.length - 1, position.ligne));
    return { ligne: ligne, plat: Math.max(0, Math.min(longueurRiche(lignes[ligne]), position.plat)) };
  }

  function memePositionRiche(a, b) {
    return a.ligne === b.ligne && a.plat === b.plat;
  }

  function ordonnerRiche(a, b) {
    var apresA = b.ligne < a.ligne || (b.ligne === a.ligne && b.plat < a.plat);
    return apresA ? [b, a] : [a, b];
  }

  /** Efface la sélection et renvoie les lignes + le point de jonction. */
  function retirerPlageRiche(lignes, debut, fin) {
    if (memePositionRiche(debut, fin)) return { lignes: copierLignesRiches(lignes), point: debut };
    var avant = copierLignesRiches(lignes.slice(0, debut.ligne));
    var apres = copierLignesRiches(lignes.slice(fin.ligne + 1));
    var premiere = lignes[debut.ligne];
    var derniere = lignes[fin.ligne];
    // Le trait ne se coupe pas : touché par la sélection, il disparaît entièrement.
    var tetePlat = premiere.type === 'trait' ? '' : premiere.plat.slice(0, debut.plat);
    var teteMarques = premiere.type === 'trait' ? [] : premiere.marques.slice(0, debut.plat).map(copierMarque);
    var queuePlat = derniere.type === 'trait' ? '' : derniere.plat.slice(fin.plat);
    var queueMarques = derniere.type === 'trait' ? [] : derniere.marques.slice(fin.plat).map(copierMarque);
    var origine = niveauDeRiche(derniere);
    // Une ligne vide effacée devant une puce ne lui prend pas sa puce.
    var efface = premiere.type === 'trait' ||
      (premiere.niveau === -1 && tetePlat === '' && queuePlat !== '');
    var niveau = efface ? origine : premiere.niveau;
    if (origine !== -1) entrainerRiche(apres, -1, origine, niveau - origine);
    var fusion = {
      type: 'texte',
      niveau: niveau,
      plat: tetePlat + queuePlat,
      marques: teteMarques.concat(queueMarques),
    };
    return {
      lignes: avant.concat([fusion], apres),
      point: { ligne: debut.ligne, plat: tetePlat.length },
    };
  }

  function marqueHeriteeRiche(ligne, plat) {
    if (ligne.type === 'trait') return marqueVide();
    var voisin = ligne.marques[plat - 1] || ligne.marques[plat] || marqueVide();
    return copierMarque(voisin);
  }

  /**
   * Le texte qu'emporte une copie, puces comprises ; la moins profonde repart du bord. `null` = une seule
   * ligne, ou pas de puce : la copie ordinaire suffit.
   */
  function copierPucesRiches(lignes, debut, fin) {
    var prises = lignes.slice(debut.ligne, fin.ligne + 1);
    var niveaux = prises.map(niveauDeRiche).filter(function (n) { return n !== -1; });
    if (prises.length < 2 || !niveaux.length) return null;
    var bord = Math.min.apply(null, niveaux);
    return prises.map(function (l, i) {
      if (l.type === 'trait') return ligneNueRiche(l);
      return ligneNueRiche({
        type: 'texte',
        niveau: l.niveau === -1 ? -1 : l.niveau - bord,
        plat: l.plat.slice(i ? 0 : debut.plat, i === prises.length - 1 ? fin.plat : undefined),
      });
    }).join('\n');
  }

  /** Une puce écrite à la main ou venue d'ailleurs : un tiret, une étoile ou un point, puis du texte. */
  var PUCE_COLLEE = /^(\s*)[-–*•◦▪·]\s+(?=\S)/;

  /**
   * Un texte à coller, ligne par ligne : son niveau de puce (-1 sans puce) et ce qui la suit. Le niveau
   * vient du retrait comparé aux puces d'au-dessus : deux espaces, quatre ou une tabulation font un cran.
   */
  function lireCollageRiche(texte) {
    var retraits = [];
    return String(texte).replace(/\r\n?/g, '\n').split('\n').map(function (ligne) {
      var puce = PUCE_COLLEE.exec(ligne);
      if (!puce) return { niveau: -1, plat: ligne };
      var retrait = puce[1].replace(/\t/g, '    ').length;
      while (retraits.length && retraits[retraits.length - 1] >= retrait) retraits.pop();
      retraits.push(retrait);
      return { niveau: retraits.length - 1, plat: ligne.slice(puce[0].length) };
    });
  }

  /** Collage : une ligne qui commence par un tiret garde sa puce, les autres sont ordinaires. */
  function insererRiche(lignes, debut, fin, texte) {
    var base = retirerPlageRiche(lignes, debut, fin);
    var point = base.point;
    var cible = base.lignes[point.ligne];
    if (cible.type === 'trait') return { lignes: base.lignes, debut: point, fin: point };
    var marque = marqueHeriteeRiche(cible, point.plat);
    var bouts = lireCollageRiche(texte);
    var teteP = cible.plat.slice(0, point.plat);
    var teteM = cible.marques.slice(0, point.plat);
    var queueP = cible.plat.slice(point.plat);
    var queueM = cible.marques.slice(point.plat);
    function marquesDe(mot) {
      var sortie = [];
      for (var i = 0; i < mot.length; i++) sortie.push(copierMarque(marque));
      return sortie;
    }
    // Au milieu d'une phrase, un tiret seul est un tiret ; une liste entière, elle, commence à la ligne.
    if (teteP !== '' && bouts[0].niveau !== -1) {
      if (bouts.length > 1) bouts.unshift({ niveau: -1, plat: '' });
      else bouts[0] = { niveau: -1, plat: String(texte) };
    }
    var neuves = bouts.map(function (bout, rang) {
      var dernier = rang === bouts.length - 1;
      return {
        type: 'texte',
        // La première ligne garde la puce où l'on colle ; une ligne sans tiret ne s'en invente pas une.
        niveau: bout.niveau !== -1
          ? Math.min(Math.max(0, cible.niveau) + bout.niveau, NIVEAUX_RICHES - 1)
          : rang === 0 ? cible.niveau : -1,
        plat: (rang === 0 ? teteP : '') + bout.plat + (dernier ? queueP : ''),
        marques: (rang === 0 ? teteM : []).concat(marquesDe(bout.plat), dernier ? queueM : []),
      };
    });
    var suite = base.lignes.slice(0, point.ligne).concat(neuves, base.lignes.slice(point.ligne + 1));
    var arriveeM = {
      ligne: point.ligne + bouts.length - 1,
      plat: (bouts.length === 1 ? teteP.length : 0) + bouts[bouts.length - 1].plat.length,
    };
    return { lignes: suite, debut: arriveeM, fin: arriveeM };
  }

  /** Le même texte, ses tirets de liste devenus des puces. */
  function pucerRiche(texte) {
    var debut = { ligne: 0, plat: 0 };
    return ecrireModeleRiche(insererRiche([ligneVideRiche(-1)], debut, debut, texte).lignes);
  }

  /**
   * « - » ou « * » puis une espace en tête d'une ligne ordinaire : la ligne devient une puce. À demander juste
   * après une INSERTION, jamais après un effacement. `null` = rien à faire. (`\s` : en bout de ligne, le
   * navigateur écrit une espace insécable.)
   */
  function puceTapeeRiche(lignes, debut, fin) {
    var ligne = lignes[debut.ligne];
    if (!memePositionRiche(debut, fin) || debut.plat !== 2) return null;
    if (ligne.type === 'trait' || ligne.niveau !== -1 || !/^[-*]\s/.test(ligne.plat)) return null;
    var base = copierLignesRiches(lignes);
    base[debut.ligne] = { type: 'texte', niveau: 0, plat: ligne.plat.slice(2), marques: ligne.marques.slice(2) };
    var arrivee = { ligne: debut.ligne, plat: 0 };
    return { lignes: base, debut: arrivee, fin: arrivee };
  }

  /**
   * Entrée. Sur une puce garnie, la ligne suivante naît au même niveau ; sur une puce VIDE,
   * on SORT de la liste d'un cran au lieu d'empiler une puce de plus.
   */
  function entreeRiche(lignes, debut, fin, enchainer) {
    if (enchainer === undefined) enchainer = true;
    var base = retirerPlageRiche(lignes, debut, fin);
    var point = base.point;
    var cible = base.lignes[point.ligne];
    if (cible.type !== 'trait' && enchainer && cible.niveau >= 0 && cible.plat.trim() === '') {
      base.lignes[point.ligne] = ligneVideRiche(cible.niveau - 1);
      entrainerRiche(base.lignes, point.ligne, cible.niveau, -1);
      var sortie = { ligne: point.ligne, plat: 0 };
      return { lignes: base.lignes, debut: sortie, fin: sortie };
    }
    var estTrait = cible.type === 'trait';
    var niveauSuite = estTrait || !enchainer ? -1 : cible.niveau;
    var haut = estTrait
      ? { type: 'trait' }
      : {
        type: 'texte',
        niveau: cible.niveau,
        plat: cible.plat.slice(0, point.plat),
        marques: cible.marques.slice(0, point.plat),
      };
    var bas = {
      type: 'texte',
      niveau: niveauSuite,
      plat: estTrait ? '' : cible.plat.slice(point.plat),
      marques: estTrait ? [] : cible.marques.slice(point.plat),
    };
    var suite = base.lignes.slice(0, point.ligne).concat([haut, bas], base.lignes.slice(point.ligne + 1));
    var arrivee = { ligne: point.ligne + 1, plat: 0 };
    return { lignes: suite, debut: arrivee, fin: arrivee };
  }

  /**
   * Un cran de plus (`sens = 1`) ou de moins (`sens = -1`), comme dans Keep : la puce emmène ses
   * sous-puces, et n'avance jamais de plus d'un cran sous celle du dessus — la première d'une liste ne
   * se décale donc pas. `null` = rien ne peut bouger.
   */
  function decalerRiche(lignes, debut, fin, sens) {
    var base = copierLignesRiches(lignes);
    var bouge = false;
    for (var i = debut.ligne; i <= fin.ligne; i++) {
      if (niveauDeRiche(base[i]) === -1) continue;
      // Les puces sélectionnées d'affilée bougent ensemble.
      var tete = i;
      while (i < fin.ligne && niveauDeRiche(base[i + 1]) !== -1) i++;
      var paquet = base.slice(tete, i + 1).filter(function (l) { return sens === 1 || l.niveau > 0; });
      if (!paquet.length) continue;
      var plancher = Math.min.apply(null, paquet.map(niveauDeRiche));
      if (sens === 1) {
        var profond = Math.max.apply(null, paquet.map(niveauDeRiche));
        for (var k = i + 1; niveauDeRiche(base[k]) > plancher; k++) profond = Math.max(profond, base[k].niveau);
        if (niveauDeRiche(base[tete]) > niveauDeRiche(base[tete - 1]) || profond === NIVEAUX_RICHES - 1) continue;
      }
      entrainerRiche(base, i, plancher, sens);
      paquet.forEach(function (l) { l.niveau += sens; });
      bouge = true;
    }
    return bouge ? { lignes: base, debut: debut, fin: fin } : null;
  }

  /** Bascule la puce de niveau 0 sur toutes les lignes touchées. */
  function basculerPuceRiche(lignes, debut, fin) {
    var base = copierLignesRiches(lignes);
    var touchees = [];
    for (var i = debut.ligne; i <= fin.ligne; i++) {
      if (base[i] && base[i].type === 'texte') touchees.push(i);
    }
    if (!touchees.length) return { lignes: base, debut: debut, fin: fin };
    var toutesAPuce = touchees.every(function (i) { return base[i].niveau >= 0; });
    if (toutesAPuce) {
      var plancher = Math.min.apply(null, touchees.map(function (i) { return base[i].niveau; }));
      entrainerRiche(base, touchees[touchees.length - 1], plancher, -1 - plancher);
    }
    touchees.forEach(function (i) {
      base[i].niveau = toutesAPuce ? -1 : (base[i].niveau >= 0 ? base[i].niveau : 0);
    });
    return { lignes: base, debut: debut, fin: fin };
  }

  /** Trait de séparation, sur sa propre ligne — jamais deux traits collés l'un à l'autre. */
  function insererTraitRiche(lignes, debut, fin) {
    var base = retirerPlageRiche(lignes, debut, fin);
    var point = base.point;
    var cible = base.lignes[point.ligne];
    if (cible.type === 'texte' && cible.plat === '') {
      // Ligne vide : elle DEVIENT le trait, et une ligne neuve s'ouvre dessous.
      var suite = base.lignes.slice(0, point.ligne)
        .concat([{ type: 'trait' }, ligneVideRiche(-1)], base.lignes.slice(point.ligne + 1));
      var a1 = { ligne: point.ligne + 1, plat: 0 };
      return { lignes: suite, debut: a1, fin: a1 };
    }
    if (point.plat === 0) {
      // En tête de ligne : le trait se pose au-dessus, sans ouvrir de ligne vide.
      var suite2 = base.lignes.slice(0, point.ligne)
        .concat([{ type: 'trait' }], base.lignes.slice(point.ligne));
      var a2 = { ligne: point.ligne + 1, plat: 0 };
      return { lignes: suite2, debut: a2, fin: a2 };
    }
    // Sinon on coupe la ligne en deux et le trait se glisse entre les deux moitiés.
    var coupee = entreeRiche(base.lignes, point, point, false);
    var rang = coupee.debut.ligne;
    var suite3 = coupee.lignes.slice(0, rang).concat([{ type: 'trait' }], coupee.lignes.slice(rang));
    var a3 = { ligne: rang + 1, plat: 0 };
    return { lignes: suite3, debut: a3, fin: a3 };
  }

  function motAutourRiche(plat, position) {
    var gauche = position;
    var droite = position;
    while (gauche > 0 && LETTRE_RICHE.test(plat.charAt(gauche - 1))) gauche -= 1;
    while (droite < plat.length && LETTRE_RICHE.test(plat.charAt(droite))) droite += 1;
    return [gauche, droite];
  }

  /**
   * Gras / italique / surlignage. Sélection vide → le style s'applique au MOT sous le
   * curseur. Tout ce qui est sélectionné le porte déjà → on le retire ; sinon on l'ajoute.
   */
  function basculerStyleRiche(lignes, debut, fin, style) {
    var d = debut;
    var f = fin;
    if (memePositionRiche(d, f)) {
      var ligneD = lignes[d.ligne];
      if (!ligneD || ligneD.type !== 'texte') return { lignes: lignes, debut: debut, fin: fin };
      var bornes = motAutourRiche(ligneD.plat, d.plat);
      if (bornes[0] === bornes[1]) return { lignes: lignes, debut: debut, fin: fin };
      d = { ligne: d.ligne, plat: bornes[0] };
      f = { ligne: d.ligne, plat: bornes[1] };
    }
    var base = copierLignesRiches(lignes);
    function tranche(i) {
      var ligne = base[i];
      return [i === d.ligne ? d.plat : 0, i === f.ligne ? f.plat : longueurRiche(ligne)];
    }
    var toutStyle = true;
    var auMoinsUn = false;
    for (var i = d.ligne; i <= f.ligne; i++) {
      var ligne = base[i];
      if (!ligne || ligne.type !== 'texte') continue;
      var t = tranche(i);
      for (var k = t[0]; k < t[1]; k++) {
        auMoinsUn = true;
        if (!ligne.marques[k][style]) toutStyle = false;
      }
    }
    if (!auMoinsUn) return { lignes: lignes, debut: debut, fin: fin };
    var valeur = !toutStyle;
    for (var j = d.ligne; j <= f.ligne; j++) {
      var l2 = base[j];
      if (!l2 || l2.type !== 'texte') continue;
      var t2 = tranche(j);
      for (var m = t2[0]; m < t2[1]; m++) l2.marques[m][style] = valeur;
    }
    return { lignes: base, debut: d, fin: f };
  }

  /** Le style est-il porté par TOUTE la sélection ? (état enfoncé des boutons). */
  function styleActifRiche(lignes, debut, fin, style) {
    var bornes = ordonnerRiche(debut, fin);
    var d = bornes[0];
    var f = bornes[1];
    if (memePositionRiche(d, f)) {
      var ligne = lignes[d.ligne];
      if (!ligne || ligne.type !== 'texte') return false;
      var voisin = ligne.marques[d.plat - 1] || ligne.marques[d.plat];
      return !!(voisin && voisin[style]);
    }
    var auMoinsUn = false;
    for (var i = d.ligne; i <= f.ligne; i++) {
      var l = lignes[i];
      if (!l || l.type !== 'texte') continue;
      var de = i === d.ligne ? d.plat : 0;
      var a = i === f.ligne ? f.plat : l.plat.length;
      for (var k = de; k < a; k++) {
        auMoinsUn = true;
        if (!l.marques[k][style]) return false;
      }
    }
    return auMoinsUn;
  }

  /** Efface la sélection, rien de plus. */
  function supprimerSelectionRiche(lignes, debut, fin) {
    var base = retirerPlageRiche(lignes, debut, fin);
    return { lignes: base.lignes, debut: base.point, fin: base.point };
  }

  /**
   * Retour arrière (`sens = -1`) et Suppr (`sens = 1`), quand ils touchent aux LIGNES : le navigateur, lui,
   * laisserait des puces fantômes. En tête de puce, on recule d'un niveau, puis la puce s'en va ; en tête
   * d'une ligne ordinaire, elle rejoint celle du dessus ; un trait se supprime d'un coup.
   * `null` au milieu d'une ligne : l'effacement ordinaire reste celui du navigateur.
   */
  function effacerRiche(lignes, debut, fin, sens) {
    if (debut.ligne !== fin.ligne) return supprimerSelectionRiche(lignes, debut, fin);
    if (!memePositionRiche(debut, fin)) return null;
    var ligne = debut.ligne;
    if (sens === 1) {
      if (debut.plat < longueurRiche(lignes[ligne]) || ligne === lignes.length - 1) return null;
      return supprimerSelectionRiche(lignes, debut, { ligne: ligne + 1, plat: 0 });
    }
    if (debut.plat !== 0) return null;
    var base = copierLignesRiches(lignes);
    var cible = base[ligne];
    if (cible.type === 'texte' && cible.niveau >= 0) {
      entrainerRiche(base, ligne, cible.niveau, -1);
      cible.niveau -= 1;
      return { lignes: base, debut: debut, fin: debut };
    }
    if (ligne === 0) return null;
    if (base[ligne - 1].type === 'trait') {
      base.splice(ligne - 1, 1);
      var arrivee = { ligne: ligne - 1, plat: 0 };
      return { lignes: base, debut: arrivee, fin: arrivee };
    }
    return supprimerSelectionRiche(lignes, { ligne: ligne - 1, plat: longueurRiche(base[ligne - 1]) }, debut);
  }

  // ============================================================================
  // COURSES — logique pure de l'onglet (SPEC_courses_vivantes du 25-12-2026).
  //
  // Le téléphone garde le fichier du PC tel quel, et à côté les gestes faits ici, chacun avec son heure :
  // « je le veux » (`coche_le`, avec quantité, commentaire et magasin) et « je l'ai » (`pris_le`). Article
  // par article, le geste le plus récent gagne, ici comme au PC. Un geste part jusqu'à ce que le fichier du
  // PC le montre, ou en montre un plus récent.
  //
  // ⚠️ Décocher est un geste daté, jamais une absence. Les formats sont le miroir de `courses/contrats.rs`,
  // et la fusion celui de `courses/vivantes.rs`.
  // ============================================================================

  var FORMAT_COURSES = 'cockpit-courses';
  // ⚠️ Les courses ont leur propre version de contrat : celle des notes reste 1. Le fichier du PC est en 3 ;
  // les envois du téléphone sont en 4 depuis qu'ils portent des gestes datés.
  var VERSION_COURSES = 3;
  var VERSION_ETATS = 4;
  var FORMAT_COCHES = 'cockpit-courses-coches';

  var LIBELLE_SANS_ENSEIGNE = 'Sans magasin';

  function enseignePar(enseignes, id) {
    if (id === null || id === undefined) return null;
    var trouvee = (enseignes || []).filter(function (e) { return e.id === id; })[0];
    return trouvee || null;
  }

  function libelleEnseigne(enseignes, id) {
    var e = enseignePar(enseignes, id);
    return e ? e.libelle : LIBELLE_SANS_ENSEIGNE;
  }

  /** Le volet **par défaut** d'un magasin. */
  function voletDe(enseignes, id) {
    var e = enseignePar(enseignes, id);
    return e && e.volet === 'drive_en_ligne' ? 'drive_en_ligne' : 'sur_place';
  }

  function choisiAilleurs(article) {
    return article.coche_enseigne_id !== undefined && article.coche_enseigne_id !== null;
  }

  /**
   * Où cet article s'achète : **trois règles, et leur ORDRE est le contrat** (08-09-2026).
   * 1. Un magasin choisi pour cette course décide seul.
   * 2. Une rupture constatée envoie sur place : il n'est pas là où on le prend d'habitude.
   * 3. Sinon, le volet de l'article.
   *
   * ⚠️ **Jumeau exact de `volet_de_la_ligne` (`courses/fichiers.rs`) et de `voletDeLaLigne`
   * (`courses/api.ts`).**
   */
  function voletCourse(article, enseignes) {
    if (choisiAilleurs(article)) return voletDe(enseignes, article.coche_enseigne_id);
    if (String(article.indisponible_le || '').trim() !== '') return 'sur_place';
    return article.volet === 'drive_en_ligne' ? 'drive_en_ligne' : 'sur_place';
  }

  /** `2026-09-08` → `08/09/2026`. Une entrée qui n'est pas une date ressort telle quelle. */
  function jourFrancaisCourses(iso) {
    var jour = String(iso || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(jour)) return jour;
    return jour.slice(8, 10) + '/' + jour.slice(5, 7) + '/' + jour.slice(0, 4);
  }

  // ---- Lecture du fichier du PC (§8.1) ----
  //
  // Même doctrine que `parseReferentiel` : format inconnu et version inconnue sont refusés
  // par une phrase que Julien peut lire, jamais par une demi-lecture.
  function parseCourses(texte) {
    var brut;
    try {
      brut = JSON.parse(texte);
    } catch (e) {
      return { ok: false, erreur: "Ce fichier n'est pas lisible (JSON invalide)." };
    }
    if (!brut || typeof brut !== 'object' || brut.format !== FORMAT_COURSES) {
      return {
        ok: false,
        erreur: "Ce n'est pas le fichier du PC. Choisis « courses - du PC vers le telephone.json ».",
      };
    }
    if (brut.version !== VERSION_COURSES) {
      return {
        ok: false,
        versionInconnue: true,
        erreur:
          'Ce fichier est en version ' + brut.version + ', que cette application ne comprend pas. ' +
          "Mets à jour l'application avant de le charger.",
      };
    }
    var refs = brut.references && typeof brut.references === 'object' ? brut.references : {};
    return {
      ok: true,
      genere_le: brut.genere_le || '',
      // Ce PC sait lire des gestes datés. Sinon ils attendent ici : un Cockpit d'avant refuserait l'envoi.
      vivantes: brut.coches_vivantes === true,
      themes: Array.isArray(brut.themes) ? brut.themes : [],
      articles: Array.isArray(brut.articles) ? brut.articles : [],
      enseignes: Array.isArray(refs.enseignes) ? refs.enseignes : [],
      familles: Array.isArray(refs.familles) ? refs.familles : [],
      achats: Array.isArray(refs.achats) ? refs.achats : [],
      ephemere: brut.ephemere && typeof brut.ephemere === 'object' ? brut.ephemere : null,
      lots_recus: Array.isArray(brut.lots_recus)
        ? brut.lots_recus.filter(function (u) { return typeof u === 'string'; })
        : [],
    };
  }

  // ---- Les gestes faits ici ----
  //
  // Un état : { coche, coche_le, quantite, commentaire, enseigne_id, pris, pris_le, parti }. Une heure vide
  // dit « pas touché ici ». `parti` retient ce qui est déjà en route.

  function copieAvec(objet, plus) {
    return Object.assign({}, objet, plus);
  }

  var RIEN_COCHE = { coche: false, quantite: '', commentaire: '', enseigne_id: null };

  function etatVierge() {
    return { coche: false, coche_le: '', quantite: '', commentaire: '', enseigne_id: null, pris: false, pris_le: '', parti: '' };
  }

  /** Les articles tels qu'on doit les voir : ceux du PC, avec les gestes d'ici qui sont plus récents. */
  function vueCourses(articles, etats) {
    return (articles || []).map(function (a) {
      var e = (etats || {})[a.uuid];
      var vu = copieAvec(a, { coche_le: a.coche_le || '', pris_le: a.pris_le || '', pris: !!a.pris });
      if (e && e.coche_le > vu.coche_le) {
        Object.assign(vu, {
          coche: e.coche, quantite: e.quantite, commentaire: e.commentaire,
          coche_enseigne_id: e.enseigne_id, coche_le: e.coche_le,
        });
      }
      if (e && e.pris_le > vu.pris_le) Object.assign(vu, { pris: e.pris, pris_le: e.pris_le });
      // « Pris » ne veut rien dire d'un article qui n'est pas dans la liste.
      if (!vu.coche) vu.pris = false;
      return vu;
    });
  }

  /**
   * L'état d'un article après un geste. `vu` sort de `vueCourses`.
   *  - `{ coche: true | false }` : il entre dans la liste, ou il en sort. Tout repart de zéro.
   *  - `{ quantite, commentaire, enseigne_id }`, un seul suffit : on précise. « Pris » ne bouge pas.
   *  - `{ pris: true | false }` : au magasin. La coche et son heure ne bougent pas.
   */
  function gesteCourse(vu, etat, geste) {
    var e = copieAvec(etatVierge(), etat);
    if (geste.pris !== undefined) return copieAvec(e, { pris: geste.pris, pris_le: heureApres(vu.pris_le) });
    e.coche_le = heureApres(vu.coche_le);
    if (geste.coche !== undefined) {
      return Object.assign(e, RIEN_COCHE, { coche: geste.coche, pris: false, pris_le: heureApres(vu.pris_le) });
    }
    return Object.assign(e, {
      coche: true, quantite: vu.quantite || '', commentaire: vu.commentaire || '',
      enseigne_id: choisiAilleurs(vu) ? vu.coche_enseigne_id : null,
    }, geste);
  }

  /** Ce qui reste à dire au PC : un geste que son fichier montre, ou qu'il a dépassé, s'oublie ici. */
  function menageEtats(articles, etats) {
    var auPc = {};
    (articles || []).forEach(function (a) { auPc[a.uuid] = a; });
    var reste = {};
    Object.keys(etats || {}).forEach(function (u) {
      var a = auPc[u];
      var e = etats[u];
      if (a && (e.coche_le > (a.coche_le || '') || e.pris_le > (a.pris_le || ''))) reste[u] = e;
    });
    return reste;
  }

  /** Deux copies des gestes (l'appli ouverte deux fois) : le plus récent de chaque. */
  function fusionnerEtats(ici, la) {
    var tout = copieAvec(ici || {});
    Object.keys(la || {}).forEach(function (u) {
      var a = tout[u];
      var b = la[u];
      if (!a) {
        tout[u] = b;
        return;
      }
      var veut = b.coche_le > a.coche_le ? b : a;
      var pris = b.pris_le > a.pris_le ? b : a;
      var e = copieAvec(veut, { pris: pris.pris, pris_le: pris.pris_le });
      e.parti = [a.parti, b.parti].indexOf(signatureEtat(e)) === -1 ? '' : signatureEtat(e);
      tout[u] = e;
    });
    return tout;
  }

  function signatureEtat(e) {
    return e.coche_le + '|' + e.pris_le;
  }

  /** Combien de gestes ne sont pas encore en route. */
  function nbEtatsAEnvoyer(etats) {
    return Object.keys(etats || {}).filter(function (u) { return etats[u].parti !== signatureEtat(etats[u]); }).length;
  }

  function etatsPartis(etats) {
    var tout = {};
    Object.keys(etats).forEach(function (u) { tout[u] = copieAvec(etats[u], { parti: signatureEtat(etats[u]) }); });
    return tout;
  }

  /** L'envoi s'est perdu : tout ce qui n'est pas confirmé repartira. */
  function etatsARedire(etats) {
    var tout = {};
    Object.keys(etats).forEach(function (u) { tout[u] = copieAvec(etats[u], { parti: '' }); });
    return tout;
  }

  /** L'envoi : TOUS les gestes que le PC n'a pas encore montrés. Le relire deux fois ne change rien. */
  function lotCourses(etats, uuidLot, genereLe) {
    return {
      format: FORMAT_COCHES,
      version: VERSION_ETATS,
      uuid: uuidLot,
      genere_le: genereLe,
      etats: Object.keys(etats).map(function (u) {
        var e = etats[u];
        return {
          article_uuid: u, coche: e.coche, coche_le: e.coche_le, quantite: e.quantite, commentaire: e.commentaire,
          enseigne_id: e.enseigne_id, pris: e.pris, pris_le: e.pris_le,
        };
      }),
    };
  }

  /**
   * Ce que le téléphone d'avant (v35) gardait, devenu des gestes datés. Une seule fois, au passage.
   * `avant` : `coches` (faites ici, pas parties), `envoyees` (parties le `envoyees_le`, pas confirmées),
   * `remise` (« Tout décocher » que le PC n'a pas encore lu ; parti le `remise_le`, s'il l'est), `pris`
   * (de la liste affichée).
   */
  function etatsDepuisAvant(articles, avant) {
    var etats = {};
    (articles || []).forEach(function (a) {
      var ici = avant.coches[a.uuid];
      var envoyee = avant.envoyees[a.uuid];
      var voulue = ici || envoyee;
      var vu = vueCourses([a], {})[0];
      if (voulue) {
        etats[a.uuid] = gesteCourse(vu, null, {
          quantite: voulue.quantite || vu.quantite, commentaire: voulue.commentaire || vu.commentaire,
          enseigne_id: voulue.enseigne_id === undefined ? vu.coche_enseigne_id || null : voulue.enseigne_id,
        });
        // Partie avant : ce que le PC a fait depuis doit passer devant.
        if (!ici && avant.envoyees_le) etats[a.uuid].coche_le = avant.envoyees_le;
      } else if (avant.remise && vu.coche) {
        etats[a.uuid] = gesteCourse(vu, null, { coche: false });
        if (avant.remise_le) etats[a.uuid].coche_le = etats[a.uuid].pris_le = avant.remise_le;
      }
      if (avant.pris[a.uuid] && (voulue || (vu.coche && !avant.remise))) {
        etats[a.uuid] = gesteCourse(vu, etats[a.uuid], { pris: true });
      }
    });
    return etats;
  }

  // ---- Le regroupement à deux niveaux, magasin → rayon ----
  //
  // Miroir de `ranger` côté PC. Les deux écrans doivent montrer le MÊME rangement : c'est
  // ce qui fait qu'on retrouve un article au même endroit sur les deux appareils.
  function grouperCourses(articles, themes, enseignes) {
    var rangTheme = {};
    themes.forEach(function (t, i) { rangTheme[t.libelle] = t.ordre || i + 1; });

    var parEnseigne = {};
    articles.forEach(function (a) {
      var cle = String(a.enseigne_id === null || a.enseigne_id === undefined ? 0 : a.enseigne_id);
      if (!parEnseigne[cle]) parEnseigne[cle] = {};
      var theme = String(a.theme || '');
      if (!parEnseigne[cle][theme]) parEnseigne[cle][theme] = [];
      parEnseigne[cle][theme].push(a);
    });

    // L'ordre des magasins est celui de la BASE, que Julien réordonne à la main : c'est
    // l'ordre dans lequel il fait ses courses.
    var rangEnseigne = {};
    (enseignes || []).forEach(function (e, i) { rangEnseigne[String(e.id)] = i; });

    return Object.keys(parEnseigne)
      .map(function (cle) {
        var id = Number(cle) || null;
        var blocs = Object.keys(parEnseigne[cle])
          .map(function (theme) {
            var liste = parEnseigne[cle][theme].slice().sort(function (a, b) {
              return (a.ordre || 0) - (b.ordre || 0);
            });
            return { theme: theme, ordre: rangTheme[theme] || 9999, articles: liste };
          })
          .sort(function (a, b) { return a.ordre - b.ordre; });
        var total = 0;
        blocs.forEach(function (b) { total += b.articles.length; });
        return {
          cle: cle,
          id: id,
          libelle: id === null ? LIBELLE_SANS_ENSEIGNE : libelleEnseigne(enseignes, id),
          themes: blocs,
          total: total,
        };
      })
      .sort(function (a, b) {
        var ra = rangEnseigne[a.cle];
        var rb = rangEnseigne[b.cle];
        return (ra === undefined ? 99 : ra) - (rb === undefined ? 99 : rb);
      });
  }

  // Repli de casse et d'accents — « video » trouve « vidéo ». Même règle que sur le PC.
  function replierTexte(texte) {
    return String(texte || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  // Plusieurs mots = ET, et les mêmes champs que sur le PC : le rayon et la nature d'achat se cherchent
  // aussi, les prix non.
  function filtrerCourses(articles, requete, rapides) {
    var mots = replierTexte(requete).split(/\s+/).filter(Boolean);
    return articles.filter(function (a) {
      if (rapides && !a.repas_rapide) return false;
      if (mots.length === 0) return true;
      var texte = replierTexte([a.nom, a.theme, a.famille, a.achat, a.enseigne_detail, a.remarque, a.notes].join('\n'));
      return mots.every(function (mot) { return texte.indexOf(mot) !== -1; });
    });
  }

  /**
   * Ma liste : les articles cochés, par magasin et par façon d'y acheter, « sur place » d'abord. Même ordre
   * et mêmes lignes que sur le PC (`composer_volets` et `parMagasin`). `articles` sort de `vueCourses`.
   *
   * `passes` : ce qu'on n'a pas trouvé au drive et qu'on ira chercher soi-même. Ce choix reste ici.
   */
  function listeCourses(articles, enseignes, passes) {
    var lignes = (articles || []).filter(function (a) { return a.coche; }).map(function (a) {
      var ailleurs = choisiAilleurs(a);
      var magasin = ailleurs ? a.coche_enseigne_id : a.enseigne_id;
      var drive = voletCourse(a, enseignes) === 'drive_en_ligne';
      var passe = drive && !!(passes || {})[a.uuid];
      var libelle = libelleEnseigne(enseignes, magasin);
      return {
        uuid: a.uuid,
        nom: a.nom,
        theme: a.theme || '',
        magasin: libelle,
        lieu: drive && !passe ? 'drive' : 'sur place',
        // Le détail de lieu n'a de sens que dans le magasin habituel.
        detail: ailleurs || a.enseigne_detail === libelle ? '' : a.enseigne_detail || '',
        quantite: a.quantite || '',
        commentaire: a.commentaire || '',
        remarque: a.remarque || '',
        prix: (a.prix || {})[String(magasin)] || '',
        rupture: ailleurs ? '' : String(a.indisponible_le || '').trim(),
        pris: a.pris,
        drive: drive,
        passe: passe,
      };
    });
    var cle = function (l) { return [l.lieu === 'drive' ? 1 : 0, l.magasin === LIBELLE_SANS_ENSEIGNE ? '' : l.magasin, l.theme, l.nom]; };
    lignes.sort(function (x, y) {
      var a = cle(x);
      var b = cle(y);
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
      return 0;
    });
    var groupes = [];
    lignes.forEach(function (l) {
      var dernier = groupes[groupes.length - 1];
      if (dernier && dernier.magasin === l.magasin && dernier.lieu === l.lieu) dernier.lignes.push(l);
      else groupes.push({ magasin: l.magasin, lieu: l.lieu, lignes: [l] });
    });
    return groupes;
  }

  // ---- Ce que le téléphone FABRIQUE ----

  // `{prefixe} AAAA-MM-JJ HHhMMmSS xxxxxx.json` — même nommeur que le lot de notes,
  // seul le préfixe change. L'ordre alphabétique reste l'ordre chronologique.
  function nomFichierCourses(prefixe, uuidFichier, d) {
    d = d || new Date();
    var court = String(uuidFichier || '').replace(/[^0-9a-f]/gi, '').slice(0, 6).toLowerCase();
    while (court.length < 6) court += '0';
    return (
      prefixe + ' ' + dateISO(d) + ' ' + deux(d.getHours()) + 'h' + deux(d.getMinutes()) + 'm' +
      deux(d.getSeconds()) + ' ' + court + '.json'
    );
  }

  // ⚠️ **Le nom dit le sens** (08-10-2026), et le relais n'accepte que celui-là. Sans accents : il passe
  // par Android et par Drive.
  var PREFIXE_ENVOI = 'courses - du telephone vers le PC -';
  // Le fichier que le PC écrit pour le téléphone. Toujours le même nom.
  var NOM_FICHIER_PC = 'courses - du PC vers le telephone.json';

  function cochesFilename(uuidLot, d) {
    return nomFichierCourses(PREFIXE_ENVOI, uuidLot, d);
  }

  function documentJson(doc) {
    return JSON.stringify(doc, null, 2);
  }

  global.Core = {
    PREFIXE_LIAISON: PREFIXE_LIAISON,
    parseCodeLiaison: parseCodeLiaison,
    FORMAT_LOT: FORMAT_LOT,
    FORMAT_PROJETS: FORMAT_PROJETS,
    FORMAT_BACKLOGS: FORMAT_BACKLOGS,
    FORMAT_COURSES: FORMAT_COURSES,
    FORMAT_COCHES: FORMAT_COCHES,
    VERSION: VERSION,
    SEPARATEUR: SEPARATEUR,
    dateISO: dateISO,
    horodatage: horodatage,
    dateFr: dateFr,
    horodatageFr: horodatageFr,
    dateHeure: dateHeure,
    dateValide: dateValide,
    grilleMois: grilleMois,
    nomMois: nomMois,
    uuid: uuid,
    lotFilename: lotFilename,
    buildLot: buildLot,
    lotJson: lotJson,
    parseReferentiel: parseReferentiel,
    noteTypee: noteTypee,
    heureApres: heureApres,
    aEnvoyer: aEnvoyer,
    mettreNoteANiveau: mettreNoteANiveau,
    fusionnerNotes: fusionnerNotes,
    perduesSansEnvoi: perduesSansEnvoi,
    joindreIdee: joindreIdee,
    separerIdee: separerIdee,
    ideeDeTexte: ideeDeTexte,
    texteIdee: texteIdee,
    fusionnerIdees: fusionnerIdees,
    perduesIdees: perduesIdees,
    categorieAccueil: categorieAccueil,
    COULEURS: COULEURS,
    CATEGORIES_MAX: CATEGORIES_MAX,
    COLONNES_MAX: COLONNES_MAX,
    FAMILLE_MAX: FAMILLE_MAX,
    fusionnerCategories: fusionnerCategories,
    categorieDe: categorieDe,
    categoriesDuLot: categoriesDuLot,
    trierCategories: trierCategories,
    nomPropre: nomPropre,
    famillePropre: famillePropre,
    completerFamilles: completerFamilles,
    fusionnerTickets: fusionnerTickets,
    perduesTickets: perduesTickets,
    indexColonnes: indexColonnes,
    colonneDe: colonneDe,
    nomColonne: nomColonne,
    nomSitue: nomSitue,
    colonneDesignee: colonneDesignee,
    placeurIdees: placeurIdees,
    sommaireIdees: sommaireIdees,
    groupesIdees: groupesIdees,
    chercherIdees: chercherIdees,
    teinteColonne: teinteColonne,
    rangeesColonnes: rangeesColonnes,
    sommaireBacklog: sommaireBacklog,
    groupesBacklog: groupesBacklog,
    aFaireParProjet: aFaireParProjet,
    chercherTickets: chercherTickets,
    premiereColonne: premiereColonne,
    colonneDuNeuf: colonneDuNeuf,
    colonneDuNom: colonneDuNom,
    confondue: confondue,
    daterTicket: daterTicket,
    badgeTicket: badgeTicket,
    projetsDe: projetsDe,
    trierNotes: trierNotes,
    repartirNotes: repartirNotes,
    apercuCarte: apercuCarte,
    decouperNote: decouperNote,
    texteDicte: texteDicte,
    ajouterDicte: ajouterDicte,
    ficheVierge: ficheVierge,
    heureValide: heureValide,
    heureNormalisee: heureNormalisee,
    liensPropres: liensPropres,
    validerFicheTicket: validerFicheTicket,
    validerFicheIdee: validerFicheIdee,
    chargeTicket: chargeTicket,
    chargeIdee: chargeIdee,
    ficheDepuisCharge: ficheDepuisCharge,
    pageDuJour: pageDuJour,
    dateEnMots: dateEnMots,
    chercherPartout: chercherPartout,
    apercuTrouve: apercuTrouve,
    texteDuPartage: texteDuPartage,
    texteDe: texteDe,
    colonnesCiblables: colonnesCiblables,
    categoriesDe: categoriesDe,
    estSeparateur: estSeparateur,
    noteVide: noteVide,
    lignesParlantes: lignesParlantes,
    htmlTexteRiche: htmlTexteRiche,
    texteNuRiche: texteNuRiche,
    lireModeleRiche: lireModeleRiche,
    ecrireModeleRiche: ecrireModeleRiche,
    deplierRiche: deplierRiche,
    replierRiche: replierRiche,
    morceauxRiches: morceauxRiches,
    niveauPuceRiche: niveauPuceRiche,
    PUCES_RICHES: PUCES_RICHES,
    NIVEAUX_RICHES: NIVEAUX_RICHES,
    bornerRiche: bornerRiche,
    ordonnerRiche: ordonnerRiche,
    insererRiche: insererRiche,
    puceTapeeRiche: puceTapeeRiche,
    pucerRiche: pucerRiche,
    entreeRiche: entreeRiche,
    decalerRiche: decalerRiche,
    basculerPuceRiche: basculerPuceRiche,
    insererTraitRiche: insererTraitRiche,
    basculerStyleRiche: basculerStyleRiche,
    styleActifRiche: styleActifRiche,
    effacerRiche: effacerRiche,
    supprimerSelectionRiche: supprimerSelectionRiche,
    copierPucesRiches: copierPucesRiches,
    // Courses.
    parseCourses: parseCourses,
    vueCourses: vueCourses,
    gesteCourse: gesteCourse,
    menageEtats: menageEtats,
    fusionnerEtats: fusionnerEtats,
    nbEtatsAEnvoyer: nbEtatsAEnvoyer,
    etatsPartis: etatsPartis,
    etatsARedire: etatsARedire,
    lotCourses: lotCourses,
    etatsDepuisAvant: etatsDepuisAvant,
    listeCourses: listeCourses,
    voletDe: voletDe,
    voletCourse: voletCourse,
    jourFrancaisCourses: jourFrancaisCourses,
    libelleEnseigne: libelleEnseigne,
    grouperCourses: grouperCourses,
    filtrerCourses: filtrerCourses,
    replierTexte: replierTexte,
    cochesFilename: cochesFilename,
    NOM_FICHIER_PC: NOM_FICHIER_PC,
    documentJson: documentJson,
    VERSION_COURSES: VERSION_COURSES,
  };
})(window);

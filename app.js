// app.js — INTERFACE de l'application mobile de notes du Cockpit.
//
// Vanilla, sans framework : un objet d'état unique `S`, un `render()` qui réécrit l'écran,
// et une délégation d'événements posée une seule fois (aucun gestionnaire à rebrancher
// après chaque rendu). Toute confirmation passe par une **modale maison**, jamais par un
// dialogue du navigateur ; une confirmation posée par-dessus un autre calque passe devant.
//
// Quatre écrans : **Écrire** (note libre, ticket ou idée — SPEC notes typées §4.1), **File**
// (envoyer, recevoir les référentiels), **Backlogs** et **Idées** (consultations en lecture
// seule). Le bloc « Envoi vers le PC » est nettement séparé du bouton d'enregistrement : ce
// sont deux gestes de nature opposée — l'un remplit la file, l'autre la vide — et les coller
// a déjà coûté des erreurs de manipulation sur l'application de budget.
(function (global) {
  'use strict';

  var Core = global.Core;
  var Store = global.Store;

  var S = {
    ecran: 'note',
    // Genre de saisie (SPEC notes typées §4.1) : 'note' par défaut ; après l'enregistrement
    // d'un ticket ou d'une idée, on REVIENT à 'note' (D5) — le projet, lui, est conservé.
    genre: 'note',
    // La fiche du formulaire Ticket/Idée (Core.ficheVierge) ; sans objet pour une note.
    fiche: Core.ficheVierge(),
    texte: '',
    cible: null,
    cibleNom: '',
    date: Core.dateISO(),
    edition: null,
    notes: [],
    projets: [],
    projetsGenereLe: '',
    backlogs: [],
    backlogsGenereLe: '',
    // Colonne RDV GLOBALE : les RDV de tous les projets, montrés dans le Backlog de
    // chacun — miroir du Cockpit (SPEC 08 §6).
    backlogsRdv: [],
    backlogProjet: null,
    colonneOuverte: null,
    ticket: null,
    // Écran « Idées » (lecture seule, §4.5) — même patron que les backlogs.
    ideeProjet: null,
    categorieOuverte: null,
    idee: null,
    // `cible` du mini-calendrier : 'note' (date de saisie) ou 'fiche' (échéance / jour du
    // rendez-vous du formulaire Ticket).
    calendrier: null,
    confirmation: null,
    // Lot fabriqué d'avance, en attente du « Confirmer » (voir `preparerEnvoi`).
    lotPret: null,
    // Panneau d'accompagnement du dépôt : il RESTE à l'écran jusqu'à ce que Julien le
    // ferme. Un message fugace ne suffit pas — le transport est manuel, il faut le guider.
    depot: null,
    // Dernier lot fabriqué, conservé pour pouvoir le retélécharger sans rien renvoyer.
    dernierLot: null,
    // « Envoyées » est repliée par défaut : la liste ne cesse de grandir (rien n'est jamais
    // purgé) et deviendrait un mur. **Repli d'AFFICHAGE seulement** — aucune note n'est
    // supprimée, « Tout renvoyer » continue de porter tout l'historique.
    toutAfficherEnvoyees: false,
    // Sélection de notes à renvoyer : `null` = mode inactif, sinon une table uuid → true.
    // Renvoyer ne modifie RIEN (les notes sont déjà envoyées, le PC dédoublonne par UUID) :
    // c'est une opération sans confirmation, qui ne fait que produire un fichier.
    selection: null,
    // Version affichée, LUE du nom du cache du service worker (`cockpit-notes-vN`) : elle
    // est donc toujours exacte, sans constante à tenir à jour. Sans elle, impossible de
    // savoir depuis le téléphone si une mise à jour est bien arrivée — le service worker
    // pouvant resservir l'ancienne version sans le dire.
    version: null,
    // Message fugace. `ton` colore le fond : 'erreur' (rouge), 'succes' (vert), 'neutre'
    // (encre) — les couleurs de validation classiques (avenant A4).
    message: null,
    tonMessage: 'neutre',
    minuteurMessage: null,
    // Bandeau de succès de l'écran Écrire (avenant A3) : après un enregistrement, le
    // retour à une édition vierge se voit — effacé à la prochaine saisie ou tout seul.
    succes: null,
    minuteurSucces: null,
    // Ce que l'application a constaté en posant (ou non) la notification « X à envoyer »
    // (second avenant) : affiché dans la File, pour qu'un défaut se LISE sur le téléphone
    // au lieu de se deviner.
    diagnosticNotif: 'pas encore tenté',
    // ---- Courses (18-08-2026), 5ᵉ onglet ----
    // Le référentiel importé (`courses.json`), ou `null` tant qu'il n'est pas arrivé.
    courses: null,
    // `referentiel` (cochable) ou `ephemere` (la liste qu'on tient en magasin).
    vueCourses: 'referentiel',
    sourceCourses: 'complete',
    rechercheCourses: '',
    cochesSeulementCourses: false,
    themeCourses: '',
    enseigneCourses: '',
    // Jetons de pliage : `e:<enseigne>` et `t:<enseigne>|<theme>`. Purement d'écran.
    replisCourses: {},
    // ⚠️ **Les coches du téléphone sont LOCALES** (§6) : une carte uuid → { quantite,
    // commentaire } qui ne contient QUE ce que Julien a coché ici. Elle ne modifie pas le
    // référentiel importé, et c'est ce qui rend l'envoi purement additif.
    cochesCourses: {},
    // ⚠️ **Les coches DÉJÀ ENVOYÉES au PC** (08-10-2026) : même forme, plus `lot`, l'envoi
    // qui les a portées. Elles restent cochées ici — inertes, comme celles du PC — jusqu'à
    // ce que le fichier du PC dise qu'il les a lues ; elles s'en vont alors (`lots_recus`).
    // Avant, elles restaient locales pour toujours et repartaient avec la course suivante.
    cochesEnvoyees: {},
    // ⚠️ **La liste faite SUR LE TÉLÉPHONE au moment d'envoyer** (08-10-2026 : « oui, dès
    // l'envoi »). Elle s'affiche tout de suite, PC éteint ou pas. Un fichier du PC plus
    // récent la remplace — c'est ce qui fait remonter les modifications faites là-bas.
    listeTel: null,
    // ⚠️⚠️ **« Tout décocher » fait ICI, en attente du PC** (08-10-2026 : « pourquoi je ne
    // peux pas tout décocher sur le téléphone ? »). `null`, ou { lots: [...] } — les envois
    // qui ont porté la remise. Tant qu'elle est là, les coches reçues du PC sont IGNORÉES à
    // l'écran (le PC va les perdre), et chaque envoi porte la remise avec l'état complet du
    // téléphone. Elle s'en va quand le fichier du PC acquitte un de ces envois.
    remiseCourses: null,
    // Le « pris » de la liste éphémère — local aussi, et il ne part JAMAIS : la liste est
    // jetable, deux vues du même papier n'ont pas à se synchroniser.
    // ⚠️ **Rattaché à UNE liste** (08-10-2026) : { pour: '<uuid de la liste>', articles }.
    // Il était global, et ce qu'on avait pris en septembre apparaissait déjà pris dans la
    // liste d'octobre. Une liste neuve repart de zéro.
    prisCourses: { pour: '', articles: {} },
    // ⚠️ **Les articles qu'on a fait passer du drive au « sur place », ICI et ICI SEULEMENT.**
    // Julien commande son drive, ne trouve pas un article, et veut l'acheter en magasin sans
    // rien renvoyer au PC : c'est une décision prise dans le rayon, pas une correction du
    // référentiel. Elle ne part donc dans aucun fichier, et le PC n'en saura jamais rien.
    // Forme : { pour: '<uuid de la liste éphémère>', articles: { '<uuid>': true } } — la
    // liste est nommée pour que les bascules d'hier ne s'appliquent pas à celle de demain.
    voletForce: { pour: '', articles: {} },
    // L'article dont la saisie quantité + commentaire est ouverte.
    saisieCourses: null,
    lotCoursesPret: null,
    dernierLotCourses: null,
    // ---- Échanges automatiques (23-12-2026) ----
    // { url, cle } ou `null`. Sans liaison, tout marche par fichier, comme avant.
    liaison: null,
    codeSaisi: '',
    // Dernier échange réussi, dernier échec : gardés, pour se lire même après fermeture.
    echange: {},
    echangeManuel: false,
    // Empreinte de chaque fichier du PC déjà en place : le relais répond « inchangé ».
    empreintes: {},
    // Fichiers reçus mais pas encore posés à l'écran, parce qu'on était en train d'écrire.
    recu: {},
    // Fichiers à déposer (courses, renvois) : gardés ici jusqu'au « ok » du relais.
    boite: [],
    // Notes en train de partir : ni modifiables, ni supprimables le temps de l'envoi.
    enVol: {},
    // Vrai une fois l'état relu et le brouillon remis : rien ne part avant.
    pret: false,
    // Minuteur de la recherche : la liste ne se recompose qu'à l'arrêt de la frappe.
    minuteurRecherche: null,
  };

  function racine() {
    return document.getElementById('app');
  }

  function ech(texte) {
    return String(texte == null ? '' : texte)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function signaler(texte, ton) {
    S.message = texte;
    S.tonMessage = ton === 'erreur' || ton === 'succes' ? ton : 'neutre';
    if (S.minuteurMessage) clearTimeout(S.minuteurMessage);
    S.minuteurMessage = setTimeout(function () {
      S.message = null;
      render();
    }, S.tonMessage === 'erreur' ? 4200 : 2600);
    render();
  }

  // Les couleurs de validation classiques (avenant A4) : rouge pour ce qui a échoué,
  // vert pour ce qui a abouti — le neutre reste aux informations.
  function signalerErreur(texte) {
    signaler(texte, 'erreur');
  }

  function signalerSucces(texte) {
    signaler(texte, 'succes');
  }

  // Confirmation d'enregistrement, en DEUX endroits (second avenant) : le bandeau en tête
  // de l'écran Écrire, qui dure — et le message flottant du bas, visible **où qu'on soit
  // dans la page**, car le bandeau seul obligeait à remonter pour savoir si ça avait
  // marché. Le bouton d'enregistrement étant désormais collé en bas, le message est là
  // où le pouce vient de cliquer.
  function poserSucces(texte) {
    S.succes = texte;
    if (S.minuteurSucces) clearTimeout(S.minuteurSucces);
    S.minuteurSucces = setTimeout(function () {
      S.succes = null;
      render();
    }, 6000);
    signalerSucces(texte);
  }

  // ---- Rendu -----------------------------------------------------------------

  function nbEnAttente() {
    return S.notes.filter(function (n) { return !n.envoyee; }).length;
  }

  // L'état des échanges en quelques mots, visible de partout.
  function phraseEtat(attente) {
    var notes = attente === 1 ? '1 note' : attente + ' notes';
    if (!S.liaison) return attente === 0 ? 'Tout est envoyé' : notes + ' à envoyer';
    if (S.echange.echec) {
      return (attente > 0 ? notes + ' en attente · ' : '') +
        (S.echange.refus ? 'liaison à refaire' : 'PC pas joint');
    }
    if (attente > 0) return notes + ' en route';
    return S.boite.length > 0 ? 'Envoi en cours' : 'À jour avec le PC';
  }

  function entete() {
    var attente = nbEnAttente();
    return (
      '<header class="entete">' +
      '<h1 class="marque">Notes</h1>' +
      '<span class="compteur' + (attente > 0 || (S.liaison && S.echange.echec) ? ' compteur-actif' : '') + '">' +
      ech(phraseEtat(attente)) +
      '</span>' +
      (S.version ? '<span class="version">' + ech(S.version) + '</span>' : '') +
      '</header>'
    );
  }

  function onglets() {
    var items = [
      { cle: 'note', libelle: 'Écrire' },
      { cle: 'file', libelle: 'File' },
      { cle: 'backlogs', libelle: 'Backlogs' },
      { cle: 'idees', libelle: 'Idées' },
      { cle: 'courses', libelle: 'Courses' },
    ];
    return (
      '<nav class="onglets">' +
      items
        .map(function (o) {
          return (
            '<button type="button" class="onglet' + (S.ecran === o.cle ? ' onglet-actif' : '') +
            '" data-action="onglet" data-cible="' + o.cle + '">' + o.libelle + '</button>'
          );
        })
        .join('') +
      '</nav>'
    );
  }

  // -- Écran 1 : écrire — note libre, ticket ou idée (SPEC notes typées §4.1-§4.3) --

  // Le projet sélectionné, tel que l'instantané des backlogs le connaît (colonnes avec
  // leurs ids, catégories d'idées). `null` si l'instantané ne le connaît pas.
  function projetBacklog(cle) {
    return (
      S.backlogs.filter(function (p) {
        return p.cle === cle;
      })[0] || null
    );
  }

  // Le projet visé est-il ABSENT de l'instantané ? Cas distinct d'un instantané trop
  // vieux (audit du 07-08-2026) : un projet créé après le dernier « Pousser » figure dans
  // projets.json (donc proposé comme cible) sans figurer dans backlogs.json. Dire « ton
  // instantané date d'avant les notes typées » serait faux et enverrait chercher au
  // mauvais endroit — le remède est le même, la phrase non.
  function projetHorsInstantane() {
    return S.cible !== null && S.backlogs.length > 0 && projetBacklog(S.cible) === null;
  }

  function remedePousser() {
    return S.liaison
      ? ' Laisse le Cockpit ouvert sur le PC une minute : ça se met à jour tout seul.'
      : ' Sur le PC : Réglages → « Pousser maintenant », puis recharge backlogs.json ici.';
  }

  // Pourquoi « Ticket » est grisé — `null` si possible (§4.6).
  function motifTicket() {
    if (!S.cible) return null; // le cas « sans projet » a son message commun (D1)
    if (Core.colonnesCiblables(projetBacklog(S.cible)).length === 0) {
      return projetHorsInstantane()
        ? 'Ce projet ne figure pas encore dans ton instantané des backlogs : ses colonnes ' +
          'sont inconnues ici.' + remedePousser()
        : 'Tickets indisponibles : cet instantané des backlogs date d\'avant les notes ' +
          'typées.' + remedePousser();
    }
    return null;
  }

  // Pourquoi « Idée » est grisée — `null` si possible (§4.6).
  function motifIdee() {
    if (!S.cible) return null;
    var categories = Core.categoriesDe(projetBacklog(S.cible));
    if (categories === null) {
      return projetHorsInstantane()
        ? 'Ce projet ne figure pas encore dans ton instantané des backlogs : ses ' +
          'catégories sont inconnues ici.' + remedePousser()
        : 'Idées indisponibles : cet instantané des backlogs date d\'avant les notes ' +
          'typées.' + remedePousser();
    }
    if (categories.length === 0) {
      return 'Ce projet n\'a pas encore de catégorie : crée-la dans son Tableau à idées ' +
        'sur le PC' + (S.liaison ? '.' : ', repousse, puis recharge backlogs.json.');
    }
    return null;
  }

  // Un genre devenu impossible (projet changé, référentiel rechargé) retombe sur la note
  // libre — jamais pendant une édition, qui porte déjà ses données.
  function assainirGenre() {
    if (S.edition !== null) return;
    if (S.genre === 'ticket' && (!S.cible || motifTicket() !== null)) S.genre = 'note';
    if (S.genre === 'idee' && (!S.cible || motifIdee() !== null)) S.genre = 'note';
  }

  function selecteurGenre() {
    var enEdition = S.edition !== null;
    var motifs = { note: null, ticket: motifTicket(), idee: motifIdee() };
    function segment(cle, libelle) {
      // En édition, rien n'est grisé : la note porte déjà ses données, et changer de
      // genre reste permis tant qu'elle n'est pas envoyée (§4.4).
      var grise = !enEdition && cle !== 'note' && (!S.cible || motifs[cle] !== null);
      return (
        '<button type="button" class="segment' + (S.genre === cle ? ' segment-actif' : '') +
        '"' + (grise ? ' disabled' : '') + ' data-action="genre" data-cle="' + cle + '">' +
        libelle + '</button>'
      );
    }
    var lignes = [];
    if (!enEdition) {
      if (!S.cible) {
        lignes.push('Sans projet choisi, seule la note libre part — choisis un projet ' +
          'plus bas pour un ticket ou une idée.');
      } else {
        if (motifs.ticket) lignes.push(motifs.ticket);
        if (motifs.idee && motifs.idee !== motifs.ticket) lignes.push(motifs.idee);
      }
    }
    return (
      '<section class="bloc bloc-segments">' +
      '<div class="segments">' +
      segment('note', 'Note') + segment('ticket', 'Ticket') + segment('idee', 'Idée') +
      '</div>' +
      lignes
        .map(function (l) {
          return '<p class="explication explication-segments">' + ech(l) + '</p>';
        })
        .join('') +
      '</section>'
    );
  }

  // Le corps d'une note LIBRE — inchangé.
  function blocSaisieNote(enEdition) {
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">' + (enEdition ? 'Modifier la note' : 'Nouvelle note') + '</h2>' +
      // La saisie libre est RICHE depuis le 15-08-2026, comme les fiches (« applique-le
      // aussi à notes »). Sept lignes de hauteur : de quoi écrire largement, tout en
      // laissant le choix du projet (et, au premier lancement, le bouton d'import)
      // atteignable sans faire défiler l'écran.
      //
      // ⚠️ La note finit dans un FICHIER TEXTE sur le disque de Julien, qu'il lit tel
      // quel : les marqueurs de style s'y verront (`**gras**`). C'est le prix, il est
      // connu — le trait de séparation s'y lit déjà comme une ligne de tirets.
      champRicheHtml('texte', 'saisie', S.texte, 'Écris ta note…', 'saisie-note') +
      '</section>'
    );
  }

  // La description d'une fiche est RICHE depuis le 15-08-2026 (demande de Julien : « n'est-ce
  // pas possible de créer un ticket sur le téléphone avec les puces, le gras, l'italique ? »).
  // Ce n'est plus un `textarea` mais une zone éditable, avec sa barre d'outils : le clavier
  // d'un téléphone n'a pas de touche Tab, les niveaux de puce se prennent donc au doigt.
  //
  // ⚠️ Le texte reste EXACTEMENT celui du PC (mêmes marqueurs) : ce qu'on écrit ici, le
  // Cockpit le relit tel quel, et inversement.
  function outilRiche(cle, libelle, titre) {
    return (
      '<button type="button" class="bouton bouton-doux outil-riche" data-action="riche" data-outil="' +
      cle + '" title="' + ech(titre) + '" aria-label="' + ech(titre) + '">' + libelle + '</button>'
    );
  }

  // `cible` dit OÙ le texte est rangé dans l'état : « description » (fiche d'un ticket ou
  // d'une idée) ou « texte » (saisie libre). C'est le seul écart entre les deux champs —
  // le moteur, les outils et les gestes sont rigoureusement les mêmes.
  function champRicheHtml(cible, id, valeur, invite, classe) {
    if (cible === undefined) {
      cible = 'description';
      id = 'description-riche';
      valeur = S.fiche.description;
      invite = 'Description (facultative)';
      classe = 'saisie-fiche';
    }
    var vide = String(valeur || '') === '';
    return (
      '<div class="rangee-outils rangee-outils-riche">' +
      outilRiche('puce', '\u2022 Puce', 'Puce') +
      outilRiche('niveau-moins', '\u21e4', 'Reculer la puce d\'un niveau') +
      outilRiche('niveau-plus', '\u21e5', 'Avancer la puce d\'un niveau') +
      outilRiche('gras', '<b>G</b>', 'Gras') +
      outilRiche('italique', '<i>I</i>', 'Italique') +
      outilRiche('surligne', '<span class="pastille-surligne">A</span>', 'Surligner en rouge') +
      outilRiche('trait', '\u2014 S\u00e9parateur', 'Trait de s\u00e9paration') +
      '</div>' +
      '<div class="saisie-riche-boite">' +
      '<div class="saisie champ-riche-js tr-rendu ' + classe + ' saisie-riche' +
      (vide ? ' saisie-riche-vide' : '') + '" id="' + id + '" data-cible="' + cible + '" ' +
      'contenteditable="true" role="textbox" aria-multiline="true" aria-label="' + ech(invite) +
      '" data-invite="' + ech(invite) + '">' +
      Core.htmlTexteRiche(valeur) +
      '</div></div>'
    );
  }

  // Titre + description, communs aux deux fiches.
  function champsTitreDescription(quoi, enEdition) {
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">' +
      (enEdition ? 'Modifier ' + (quoi === 'ticket' ? 'le ticket' : "l'idée")
        : quoi === 'ticket' ? 'Nouveau ticket' : 'Nouvelle idée') +
      '</h2>' +
      '<input type="text" class="champ" data-champ="titre" placeholder="Titre" value="' +
      ech(S.fiche.titre) + '">' +
      champRicheHtml() +
      '</section>'
    );
  }

  // Les liens web, communs aux deux fiches (libellé + URL, ajout/retrait).
  function blocLiens() {
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Liens web</h2>' +
      S.fiche.liens
        .map(function (l, i) {
          return (
            '<div class="rangee-lien">' +
            '<input type="text" class="champ champ-lien" data-champ="lien-libelle" data-index="' + i +
            '" placeholder="Libellé" value="' + ech(l.libelle) + '">' +
            '<input type="url" class="champ champ-lien" data-champ="lien-url" data-index="' + i +
            '" placeholder="https://…" value="' + ech(l.url) + '">' +
            '<button type="button" class="bouton bouton-danger bouton-retirer" ' +
            'data-action="fiche-retirer-lien" data-index="' + i + '" aria-label="Retirer ce lien">✕</button>' +
            '</div>'
          );
        })
        .join('') +
      '<button type="button" class="bouton bouton-doux" data-action="fiche-ajouter-lien">+ Ajouter un lien</button>' +
      '</section>'
    );
  }

  // Position d'arrivée : haut ou bas de colonne/catégorie, bas par défaut — comme le
  // formulaire du Cockpit.
  function blocPosition(libelle) {
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">' + libelle + '</h2>' +
      '<div class="segments segments-courts">' +
      ['bas', 'haut']
        .map(function (cle) {
          return (
            '<button type="button" class="segment' + (S.fiche.position === cle ? ' segment-actif' : '') +
            '" data-action="fiche-position" data-cle="' + cle + '">' +
            (cle === 'bas' ? 'En bas' : 'En haut') + '</button>'
          );
        })
        .join('') +
      '</div>' +
      '</section>'
    );
  }

  // La fiche Ticket (§4.2) : miroir du formulaire du Cockpit.
  function formulaireTicket(enEdition) {
    var colonnes = Core.colonnesCiblables(projetBacklog(S.cible));
    var pastillesColonnes = colonnes
      .map(function (c) {
        var active = !S.fiche.rdv && S.fiche.colonne_id === c.id;
        return (
          '<button type="button" class="pastille' + (active ? ' pastille-active' : '') +
          '" data-action="fiche-colonne" data-id="' + c.id + '" data-libelle="' + ech(c.libelle) +
          '" style="--teinte:' + ech(c.couleur || '#8A8F94') + '">' + ech(c.libelle) + '</button>'
        );
      })
      .join('');
    var pastilleRdv =
      '<button type="button" class="pastille pastille-rdv' + (S.fiche.rdv ? ' pastille-active' : '') +
      '" data-action="fiche-rdv">Rendez-vous</button>';
    // En édition sur un référentiel plus vieux que la note, les colonnes peuvent manquer :
    // la pré-sélection de la charge reste portée telle quelle, on le dit simplement.
    var sansColonnes = colonnes.length === 0 && !S.fiche.rdv
      ? '<p class="explication">Les colonnes de cet instantané ne sont pas ciblables — la ' +
        'pré-sélection enregistrée est conservée telle quelle.</p>'
      : '';

    var blocDate;
    if (S.fiche.rdv) {
      blocDate =
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Rendez-vous — date et heure</h2>' +
        '<div class="rangee-outils">' +
        '<button type="button" class="bouton bouton-doux bouton-date" data-action="ouvrir-calendrier-fiche">' +
        (S.fiche.date_valeur ? Core.dateFr(S.fiche.date_valeur) : 'Choisir la date') + '</button>' +
        '<input type="text" class="champ champ-heure" data-champ="heure" inputmode="numeric" ' +
        'maxlength="5" placeholder="09:30" value="' + ech(S.fiche.heure) + '">' +
        '</div>' +
        '<p class="explication">Un rendez-vous vit dans la colonne RDV, avec date et heure.</p>' +
        '</section>';
    } else {
      blocDate =
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Échéance (facultative)</h2>' +
        '<div class="rangee-outils">' +
        '<button type="button" class="bouton bouton-doux bouton-date" data-action="ouvrir-calendrier-fiche">' +
        (S.fiche.date_valeur ? Core.dateFr(S.fiche.date_valeur) : 'Aucune échéance') + '</button>' +
        (S.fiche.date_valeur
          ? '<button type="button" class="bouton bouton-doux" data-action="fiche-sans-echeance">Retirer</button>'
          : '') +
        '</div>' +
        '</section>';
    }

    return (
      champsTitreDescription('ticket', enEdition) +
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Colonne</h2>' +
      // Grille STRICTE à deux colonnes (avenant A6) — alignée, rectangulaire, rangée.
      '<div class="pastilles pastilles-rangees">' + pastillesColonnes + pastilleRdv + '</div>' +
      sansColonnes +
      '</section>' +
      blocDate +
      '<section class="bloc">' +
      '<label class="choix-ligne"><input type="checkbox" data-action="fiche-rappel"' +
      (S.fiche.rappel_home ? ' checked' : '') + '> Rappel sur le Home</label>' +
      '</section>' +
      (S.fiche.rdv ? '' : blocPosition('Position dans la colonne')) +
      blocLiens()
    );
  }

  // La fiche Idée (§4.3) : miroir du formulaire du Tableau à idées.
  function formulaireIdee(enEdition) {
    var categories = Core.categoriesDe(projetBacklog(S.cible)) || [];
    var pastillesCategories = categories
      .map(function (c) {
        var active = S.fiche.categorie_id === c.id;
        return (
          '<button type="button" class="pastille' + (active ? ' pastille-active' : '') +
          '" data-action="fiche-categorie" data-id="' + c.id + '" data-libelle="' + ech(c.libelle) +
          '" style="--teinte:' + ech(c.couleur || '#8A8F94') + '">' + ech(c.libelle) + '</button>'
        );
      })
      .join('');
    var sansCategories = categories.length === 0
      ? '<p class="explication">Les catégories de cet instantané ne sont pas ciblables — la ' +
        'pré-sélection enregistrée est conservée telle quelle.</p>'
      : '';
    var maturites = [
      { cle: 'brut', libelle: 'Brut' },
      { cle: 'creuser', libelle: 'À creuser' },
      { cle: 'mure', libelle: 'Mûre' },
    ];

    return (
      champsTitreDescription('idee', enEdition) +
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Catégorie</h2>' +
      '<div class="pastilles pastilles-rangees">' + pastillesCategories + '</div>' +
      sansCategories +
      '</section>' +
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Maturité</h2>' +
      '<div class="segments">' +
      maturites
        .map(function (m) {
          return (
            '<button type="button" class="segment' + (S.fiche.maturite === m.cle ? ' segment-actif' : '') +
            '" data-action="fiche-maturite" data-cle="' + m.cle + '">' + m.libelle + '</button>'
          );
        })
        .join('') +
      '</div>' +
      '<label class="choix-ligne"><input type="checkbox" data-action="fiche-coeur"' +
      (S.fiche.coup_de_coeur ? ' checked' : '') + '> ★ Coup de cœur</label>' +
      '</section>' +
      blocPosition('Position dans la catégorie') +
      blocLiens()
    );
  }

  function ecranNote() {
    var enEdition = S.edition !== null;
    var pastilles = S.projets
      .map(function (p) {
        return (
          '<button type="button" class="pastille' + (S.cible === p.cle ? ' pastille-active' : '') +
          '" data-action="projet" data-cle="' + ech(p.cle) + '" data-nom="' + ech(p.nom) + '"' +
          ' style="--teinte:' + ech(p.couleur || '#8A8F94') + '">' + ech(p.nom) + '</button>'
        );
      })
      .join('');
    var sansProjet =
      '<button type="button" class="pastille pastille-sans' + (S.cible === null ? ' pastille-active' : '') +
      '" data-action="projet" data-cle="" data-nom="">Sans projet</button>';

    // Sans référentiel, le message explique ET propose l'import sur place (§5.2) : aller
    // le chercher au fond d'un autre onglet ne se devine pas. Il est rendu EN TÊTE de
    // l'écran, sans quoi il tombe sous la ligne de flottaison du téléphone au moment
    // précis où il est utile — au tout premier lancement. Il disparaît dès qu'un
    // référentiel est chargé, et l'écran reprend alors son ordre normal.
    // Écrire reste possible sans projet : on ne bloque jamais la prise de note.
    var avertissement = S.projets.length === 0
      ? '<div class="avertissement">' +
        '<p class="avertissement-texte">Aucun projet chargé : les notes partiront ' +
        '<strong>sans projet</strong>. Charge <code>projets.json</code> pour pouvoir les rattacher — ' +
        'écrire reste possible sans lui.</p>' +
        '<button type="button" class="bouton bouton-fort" data-action="importer-ref">' +
        'Charger projets.json</button>' +
        '</div>'
      : '';

    var corps =
      S.genre === 'ticket' ? formulaireTicket(enEdition)
        : S.genre === 'idee' ? formulaireIdee(enEdition)
          : blocSaisieNote(enEdition);
    var libelleEnregistrer = enEdition
      ? 'Enregistrer les modifications'
      : S.genre === 'ticket' ? 'Enregistrer le ticket'
        : S.genre === 'idee' ? 'Enregistrer l\'idée'
          : 'Enregistrer la note';

    return (
      (S.succes ? '<div class="bandeau-succes" role="status">✓ ' + ech(S.succes) + '</div>' : '') +
      (avertissement === '' ? '' : '<section class="bloc">' + avertissement + '</section>') +
      selecteurGenre() +
      corps +

      '<section class="bloc" id="bloc-projet">' +
      '<h2 class="titre-bloc">Projet</h2>' +
      '<div class="pastilles">' + sansProjet + pastilles + '</div>' +
      '</section>' +

      '<section class="bloc">' +
      '<h2 class="titre-bloc">Date</h2>' +
      '<button type="button" class="bouton bouton-doux bouton-date" data-action="ouvrir-calendrier">' +
      Core.dateFr(S.date) + '</button>' +
      '</section>' +

      // BARRE D'ACTION COLLANTE (second avenant). Elle règle le « il faut appuyer deux
      // fois » : le premier appui fermait le clavier virtuel, la page se réagençait sous
      // le doigt, et le clic tombait à côté d'un bouton qui venait de bouger. Collée en
      // bas de l'écran, la cible ne se dérobe plus — et elle est atteignable sans faire
      // défiler, où qu'on soit dans un formulaire long.
      '<div class="barre-action">' +
      (enEdition
        ? '<button type="button" class="bouton bouton-doux" data-action="annuler-edition">Annuler</button>'
        : '') +
      '<button type="button" class="bouton bouton-fort" data-action="enregistrer">' +
      libelleEnregistrer + '</button>' +
      '</div>'
    );
  }

  // -- Écran 2 : la file, l'envoi, les référentiels --
  function ecranFile() {
    var attente = S.notes.filter(function (n) { return !n.envoyee; });
    var envoyees = S.notes.filter(function (n) { return n.envoyee; });

    // `avecCase` : en mode sélection, la carte porte une case « Renvoyer celle-ci ».
    function carte(n, avecCase) {
      var cochee = S.selection && S.selection[n.uuid];
      return (
        '<article class="note' + (n.envoyee ? ' note-figee' : '') + (cochee ? ' note-choisie' : '') + '">' +
        '<div class="note-haut">' +
        '<span class="note-date">' + Core.dateFr(n.date) + '</span>' +
        (n.genre === 'ticket' ? '<span class="badge-genre">Ticket</span>'
          : n.genre === 'idee' ? '<span class="badge-genre badge-idee">Idée</span>' : '') +
        '<span class="note-cible">' + ech(n.cible_nom || 'Sans projet') + '</span>' +
        '</div>' +
        '<p class="note-titre">' + ech(Core.titreNote(n.texte)) + '</p>' +
        (Core.apercuNote(n.texte) ? '<p class="note-apercu">' + ech(Core.apercuNote(n.texte)) + '</p>' : '') +
        (avecCase
          ? '<label class="note-choix"><input type="checkbox" data-action="choisir" data-uuid="' +
            ech(n.uuid) + '"' + (cochee ? ' checked' : '') + '> Renvoyer celle-ci</label>'
          : n.envoyee
            ? '<p class="note-etat">Envoyée le ' + Core.horodatageFr(n.envoye_le) + ' — figée</p>'
            : '<div class="note-actions">' +
              '<button type="button" class="bouton bouton-doux" data-action="editer" data-uuid="' + ech(n.uuid) + '">Modifier</button>' +
              '<button type="button" class="bouton bouton-danger" data-action="supprimer" data-uuid="' + ech(n.uuid) + '">Supprimer</button>' +
              '</div>') +
        '</article>'
      );
    }

    return (
      blocLiaison() +
      // Bloc d'envoi, NETTEMENT séparé du bouton d'enregistrement (écran précédent). Avec la
      // liaison, c'est le chemin de secours : il reste entier, et ne sert que si elle tombe.
      '<section class="bloc bloc-envoi">' +
      '<h2 class="titre-bloc">' + (S.liaison ? 'Secours : par fichier' : 'Envoi vers le PC') + '</h2>' +
      '<p class="explication">Le fichier se télécharge sur le téléphone : dépose-le ensuite dans le ' +
      'dossier Google Drive du Cockpit.</p>' +
      '<button type="button" class="bouton bouton-fort" data-action="envoyer"' +
      (attente.length === 0 ? ' disabled' : '') + '>' +
      (attente.length === 0 ? 'Rien à envoyer' : 'Envoyer ' + attente.length + (attente.length === 1 ? ' note' : ' notes') +
        (S.liaison ? ' par fichier' : '')) +
      '</button>' +
      // Les trois outils de renvoi vivent ENSEMBLE, ici : les chercher au fond d'une autre
      // section ne se devine pas (le renvoi sélectif y était, invisible, tout en bas).
      '<button type="button" class="bouton bouton-doux" data-action="selection-ouvrir"' +
      (S.notes.some(function (n) { return n.envoyee; }) ? '' : ' disabled') +
      '>Choisir des notes à renvoyer</button>' +
      '<button type="button" class="bouton bouton-doux" data-action="tout-renvoyer"' +
      (S.notes.length === 0 ? ' disabled' : '') + '>Tout renvoyer (réparation)</button>' +
      (S.dernierLot
        ? '<p class="indicateur dernier-lot">Dernier fichier : <span class="depot-fichier">' +
          ech(S.dernierLot.nom) + '</span></p>' +
          '<button type="button" class="bouton bouton-doux" data-action="retelecharger">' +
          'Retélécharger ce fichier</button>'
        : '') +
      '</section>' +

      // État RÉEL des notifications (second avenant) : trois états possibles, un bouton
      // qui agit, et la dernière tentative en clair — de quoi diagnostiquer depuis le
      // téléphone, sans câble ni console.
      blocNotifications(attente.length) +

      // Les deux sens du transport se suivent : ce qui part, puis ce qui arrive. La file
      // (historique) vient APRÈS — sans quoi, à la première utilisation, l'import se
      // retrouve enterré sous deux listes vides, hors de l'écran.
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Fichiers reçus du PC</h2>' +
      '<p class="indicateur">Projets : ' +
      (S.projetsGenereLe ? 'à jour du ' + Core.horodatageFr(S.projetsGenereLe) : '<strong>jamais reçus</strong>') + '</p>' +
      '<p class="indicateur">Backlogs : ' +
      (S.backlogsGenereLe ? 'à jour du ' + Core.horodatageFr(S.backlogsGenereLe) : '<strong>jamais reçus</strong>') + '</p>' +
      '<button type="button" class="bouton ' +
      (S.projets.length === 0 ? 'bouton-fort' : 'bouton-doux') +
      '" data-action="importer-ref">Charger un fichier du PC</button>' +
      '<p class="explication">Le fichier est reconnu tout seul : <code>projets.json</code> ou ' +
      '<code>backlogs.json</code>.</p>' +
      '</section>' +

      '<section class="bloc">' +
      '<h2 class="titre-bloc">À envoyer' + (attente.length ? ' · ' + attente.length : '') + '</h2>' +
      (attente.length === 0
        ? '<p class="explication">Rien en attente.</p>'
        // `carte(n, false)` EXPLICITE (avenant A7) : `map(carte)` passait l'index du
        // tableau comme drapeau, et la case « Renvoyer celle-ci » poussait sur des notes
        // jamais envoyées à partir de la deuxième.
        : attente.map(function (n) { return carte(n, false); }).join('')) +
      '</section>' +

      '<section class="bloc">' +
      '<h2 class="titre-bloc">Envoyées' + (envoyees.length ? ' · ' + envoyees.length : '') + '</h2>' +
      (envoyees.length === 0
        ? '<p class="explication">Aucune note envoyée pour l\'instant.</p>'
        : blocEnvoyees(envoyees, carte)) +
      '</section>'
    );
  }

  // L'état de la liaison, en tête de la File. Sans liaison : la proposition de la faire.
  function blocLiaison() {
    if (!S.liaison) {
      return (
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Échanges automatiques</h2>' +
        '<p class="explication">Relie ce téléphone au PC une fois : tout part et arrive ensuite ' +
        'tout seul.</p>' +
        '<button type="button" class="bouton bouton-fort" data-action="liaison-ouvrir">Relier au PC</button>' +
        '</section>'
      );
    }
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Échanges automatiques</h2>' +
      '<p class="indicateur">Dernier échange réussi : ' +
      (S.echange.ok_le ? ech(Core.horodatageFr(S.echange.ok_le)) : '<strong>aucun pour l\'instant</strong>') + '</p>' +
      (S.echange.echec
        ? '<p class="indicateur"><strong>' + ech(S.echange.echec) + '</strong> Rien n\'est perdu : ' +
          (S.echange.refus ? 'refais la liaison et tout repartira.' : 'ça repartira tout seul.') + '</p>'
        : '') +
      '<button type="button" class="bouton bouton-fort" data-action="echanger"' +
      (S.echangeManuel ? ' disabled' : '') + '>' +
      (S.echangeManuel ? 'Échange en cours…' : 'Échanger maintenant') + '</button>' +
      '<button type="button" class="bouton bouton-doux" data-action="liaison-ouvrir">Liaison avec le PC</button>' +
      '</section>'
    );
  }

  // Un seul champ, collé UNE fois. Le code n'est gardé qu'après un essai réussi, et n'est
  // plus jamais réaffiché : il ouvre tout le backlog.
  function ecranLiaison() {
    var retour = '<button type="button" class="bouton bouton-doux" data-action="onglet" data-cible="file">← Retour</button>';
    if (S.liaison) {
      return (
        '<section class="bloc">' + retour +
        '<h2 class="titre-bloc">Liaison avec le PC</h2>' +
        '<p class="explication">Ce téléphone est relié. Le code n\'est plus jamais affiché.</p>' +
        '<button type="button" class="bouton bouton-danger" data-action="liaison-oublier">Oublier la liaison</button>' +
        '</section>'
      );
    }
    return (
      '<section class="bloc">' + retour +
      '<h2 class="titre-bloc">Liaison avec le PC</h2>' +
      '<p class="explication">Colle ici le code de liaison, en entier.</p>' +
      '<input class="champ" type="text" id="liaison-code" autocomplete="off" autocapitalize="off" ' +
      'spellcheck="false" placeholder="' + Core.PREFIXE_LIAISON + '…" value="' + ech(S.codeSaisi) + '">' +
      '<button type="button" class="bouton bouton-fort" data-action="liaison-relier"' +
      (S.echangeManuel ? ' disabled' : '') + '>' + (S.echangeManuel ? 'Essai en cours…' : 'Relier') + '</button>' +
      '</section>'
    );
  }

  // Le bloc « Notifications » de la File (second avenant). Il ne se contente pas de
  // proposer : il DIT ce qui s'est passé à la dernière tentative, parce qu'une
  // notification qui n'apparaît pas n'a autrement aucune trace visible.
  function blocNotifications(nbAttente) {
    var etat = etatNotifications();
    var bouton = '';
    if (etat.cle === 'a-autoriser') {
      bouton = '<button type="button" class="bouton bouton-fort" data-action="activer-notif">' +
        'Autoriser les notifications</button>';
    } else if (etat.cle === 'ok') {
      bouton = '<button type="button" class="bouton bouton-doux" data-action="tester-notif">' +
        'Reposer la notification maintenant</button>';
    }
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Notifications</h2>' +
      '<p class="etat-notif etat-notif-' + etat.cle + '">' + ech(etat.texte) + '</p>' +
      (etat.cle === 'ok'
        ? '<p class="explication">' +
          (nbAttente > 0
            ? 'Un rappel « ' + nbAttente + ' note' + (nbAttente > 1 ? 's' : '') +
              ' à envoyer » doit être présent dans la barre du téléphone.'
            : 'Rien en attente : aucune notification à afficher.') +
          '</p>'
        : '') +
      bouton +
      '<p class="indicateur indicateur-diagnostic">Dernière tentative : ' +
      ech(S.diagnosticNotif) + '</p>' +
      '<p class="explication">Le rappel se pose quand l\'application est ouverte, puis reste ' +
      'dans la barre jusqu\'à l\'envoi.</p>' +
      '</section>'
    );
  }

  // Combien de notes envoyées sont montrées avant repli. Les autres sont TOUJOURS là —
  // seulement masquées : elles restent dans la base locale et dans « Tout renvoyer ».
  var ENVOYEES_VISIBLES = 20;

  // `carte` est passée en argument : elle est déclarée DANS `ecranFile`, donc invisible ici.
  function blocEnvoyees(envoyees, carte) {
    var enSelection = S.selection !== null;
    // En mode sélection, la liste est DÉPLIÉE : on ne coche bien que ce qu'on voit.
    var replie = !S.toutAfficherEnvoyees && !enSelection && envoyees.length > ENVOYEES_VISIBLES;
    // `listerNotes` trie du plus récent au plus ancien : la tranche montre bien les dernières.
    var montrees = replie ? envoyees.slice(0, ENVOYEES_VISIBLES) : envoyees;
    var nbChoisies = enSelection
      ? envoyees.filter(function (n) { return S.selection[n.uuid]; }).length
      : 0;

    var pied;
    if (enSelection) {
      pied =
        '<div class="barre-selection">' +
        '<button type="button" class="bouton bouton-fort" data-action="renvoyer-selection"' +
        (nbChoisies === 0 ? ' disabled' : '') + '>' +
        (nbChoisies === 0 ? 'Coche des notes' : 'Renvoyer ' + nbChoisies + (nbChoisies === 1 ? ' note' : ' notes')) +
        '</button>' +
        '<button type="button" class="bouton bouton-doux" data-action="selection-tout">' +
        (nbChoisies === envoyees.length ? 'Tout décocher' : 'Tout cocher (' + envoyees.length + ')') +
        '</button>' +
        '<button type="button" class="bouton bouton-doux" data-action="selection-fermer">Annuler</button>' +
        '</div>';
    } else if (envoyees.length > ENVOYEES_VISIBLES) {
      pied =
        '<button type="button" class="bouton bouton-doux" data-action="bascule-envoyees">' +
        (replie
          ? 'Tout afficher (' + envoyees.length + ')'
          : 'Ne montrer que les ' + ENVOYEES_VISIBLES + ' dernières') +
        '</button>';
    } else {
      pied = '';
    }

    return (
      (enSelection
        ? '<p class="explication">Coche les notes à renvoyer au PC. Elles ne seront ni modifiées ' +
          'ni dupliquées : le PC reconnaît celles qu\'il a déjà.</p>'
        : '') +
      (replie
        ? '<p class="explication">Les ' + ENVOYEES_VISIBLES + ' plus récentes. Les ' +
          (envoyees.length - ENVOYEES_VISIBLES) + ' autres sont conservées — rien n\'est jamais ' +
          'supprimé du téléphone.</p>'
        : '') +
      (!enSelection && envoyees.length > 0
        ? '<button type="button" class="bouton bouton-doux" data-action="selection-ouvrir">' +
          'Choisir des notes à renvoyer</button>'
        : '') +
      montrees
        .map(function (n) { return carte(n, enSelection); })
        .join('') +
      pied
    );
  }

  // -- Écran 3 : les backlogs, en lecture seule --
  function ecranBacklogs() {
    var bandeau =
      '<div class="bandeau-fraicheur">' +
      '<p class="bandeau-titre">' + (S.liaison ? 'Se met à jour tout seul' : 'Rafraîchis pour voir l\'état à jour') + '</p>' +
      '<p class="bandeau-detail">' +
      (S.backlogsGenereLe
        ? 'dernier instantané du ' + Core.horodatageFr(S.backlogsGenereLe)
        : 'aucun instantané reçu') +
      '</p>' +
      (S.liaison
        ? boutonEchanger('Rafraîchir')
        : '<button type="button" class="bouton bouton-fort" data-action="importer-ref">Rafraîchir</button>') +
      '</div>';

    if (S.backlogs.length === 0) {
      return (
        bandeau +
        '<section class="bloc">' +
        '<p class="explication">Aucun instantané des backlogs n\'a encore été reçu. Sur le PC, ' +
        'ouvre les Réglages du Cockpit, section « Notes du téléphone », et clique « Pousser ' +
        'maintenant » : le fichier <code>backlogs.json</code> apparaît dans le dossier Drive. ' +
        'Charge-le ici avec le bouton Rafraîchir.</p>' +
        '</section>'
      );
    }

    if (S.backlogProjet === null) {
      return (
        bandeau +
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Projets</h2>' +
        S.backlogs
          .map(function (p) {
            var nb = (p.colonnes || []).reduce(function (t, c) { return t + (c.tickets || []).length; }, 0);
            return (
              '<button type="button" class="ligne-projet" data-action="backlog-projet" data-cle="' +
              ech(p.cle) + '" style="--teinte:' + ech(p.couleur || '#8A8F94') + '">' +
              '<span class="ligne-projet-nom">' + ech(p.nom) + '</span>' +
              '<span class="ligne-projet-compte">' + nb + '</span>' +
              '</button>'
            );
          })
          .join('') +
        '</section>'
      );
    }

    var projet = S.backlogs.filter(function (p) { return p.cle === S.backlogProjet; })[0];
    if (!projet) {
      S.backlogProjet = null;
      return ecranBacklogs();
    }
    return (
      bandeau +
      '<section class="bloc">' +
      '<button type="button" class="bouton bouton-doux" data-action="backlog-retour">← Tous les projets</button>' +
      '<h2 class="titre-bloc titre-projet" style="--teinte:' + ech(projet.couleur || '#8A8F94') + '">' +
      ech(projet.nom) + '</h2>' +
      (projet.colonnes || [])
        .map(function (colonne, index) {
          var ouverte = S.colonneOuverte === index;
          // **Colonne RDV : miroir GLOBAL.** Comme au Cockpit, elle montre les RDV de TOUS
          // les projets, pas seulement ceux du projet ouvert. On retombe sur la colonne
          // propre au projet si l'instantané est plus ancien que ce champ.
          var globale = colonne.systeme === true && S.backlogsRdv.length > 0;
          var tickets = globale ? S.backlogsRdv : colonne.tickets || [];
          return (
            '<div class="colonne">' +
            '<button type="button" class="colonne-entete" data-action="backlog-colonne" data-index="' + index + '"' +
            ' style="--teinte:' + ech(colonne.couleur || '#8A8F94') + '">' +
            '<span class="colonne-nom">' + ech(colonne.libelle) +
            (globale ? ' <span class="colonne-portee">tous projets</span>' : '') + '</span>' +
            '<span class="colonne-compte">' + tickets.length + '</span>' +
            '<span class="colonne-fleche">' + (ouverte ? '▾' : '▸') + '</span>' +
            '</button>' +
            (ouverte
              ? '<div class="colonne-tickets">' +
                (tickets.length === 0
                  ? '<p class="explication">Colonne vide.</p>'
                  : tickets
                      .map(function (t, i) {
                        var etranger = globale && t.projet && t.projet.cle !== projet.cle;
                        return (
                          '<button type="button" class="ticket' +
                          (etranger ? ' ticket-etranger' : '') +
                          (t.honore ? ' ticket-honore' : '') +
                          '" data-action="backlog-ticket"' +
                          ' data-colonne="' + index + '" data-index="' + i + '"' +
                          (globale ? ' data-global="1"' : '') +
                          (etranger ? ' style="--teinte:' + ech(t.projet.couleur || '#8A8F94') + '"' : '') +
                          '>' +
                          '<span class="ticket-titre">' + ech(t.titre) + '</span>' +
                          '<span class="ticket-bas">' +
                          (etranger
                            ? '<span class="ticket-projet">' + ech(t.projet.nom) + '</span>'
                            : '') +
                          (t.honore ? '<span class="ticket-fait">✓ fait</span>' : '') +
                          (t.prioritaire_home ? '<span class="marque-prioritaire">Prioritaire Home</span>' : '') +
                          (t.date_valeur ? '<span class="ticket-date">' + ech(dateTicket(t)) + '</span>' : '') +
                          '</span>' +
                          '</button>'
                        );
                      })
                      .join('')) +
                '</div>'
              : '') +
            '</div>'
          );
        })
        .join('') +
      '</section>'
    );
  }

  function dateTicket(t) {
    if (!t.date_valeur) return '';
    var jour = Core.dateFr(t.date_valeur.slice(0, 10));
    var heure = t.date_valeur.length >= 16 ? ' à ' + t.date_valeur.slice(11, 16) : '';
    return (t.date_nature === 'rdv' ? 'RDV ' : '') + jour + heure;
  }

  function libelleMaturite(m) {
    return m === 'creuser' ? 'à creuser' : m === 'mure' ? 'mûre' : 'brut';
  }

  // -- Écran 4 : le Tableau à idées, en lecture seule (SPEC notes typées §4.5) --
  // Même patron que les backlogs : projets → catégories → cartes, même instantané
  // (`backlogs.json`), même date, même avertissement de fraîcheur (D16 de la spec
  // d'origine), même bouton Rafraîchir.
  function ecranIdees() {
    var bandeau =
      '<div class="bandeau-fraicheur">' +
      '<p class="bandeau-titre">' + (S.liaison ? 'Se met à jour tout seul' : 'Rafraîchis pour voir l\'état à jour') + '</p>' +
      '<p class="bandeau-detail">' +
      (S.backlogsGenereLe
        ? 'dernier instantané du ' + Core.horodatageFr(S.backlogsGenereLe)
        : 'aucun instantané reçu') +
      '</p>' +
      (S.liaison
        ? boutonEchanger('Rafraîchir')
        : '<button type="button" class="bouton bouton-fort" data-action="importer-ref">Rafraîchir</button>') +
      '</div>';

    if (S.backlogs.length === 0) {
      return (
        bandeau +
        '<section class="bloc">' +
        '<p class="explication">Aucun instantané n\'a encore été reçu. Sur le PC, ouvre les ' +
        'Réglages du Cockpit, section « Notes du téléphone », et clique « Pousser ' +
        'maintenant » : le fichier <code>backlogs.json</code> apparaît dans le dossier Drive. ' +
        'Charge-le ici avec le bouton Rafraîchir.</p>' +
        '</section>'
      );
    }

    // Instantané d'AVANT la tranche : les idées n'y sont pas (§4.6).
    var enrichi = S.backlogs.some(function (p) { return Array.isArray(p.categories); });
    if (!enrichi) {
      return (
        bandeau +
        '<section class="bloc">' +
        '<p class="explication">Cet instantané date d\'avant les idées. Sur le PC : ' +
        '« Pousser maintenant », puis recharge <code>backlogs.json</code> ici.</p>' +
        '</section>'
      );
    }

    if (S.ideeProjet === null) {
      return (
        bandeau +
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Projets</h2>' +
        S.backlogs
          .map(function (p) {
            var categories = Core.categoriesDe(p) || [];
            var nb = categories.reduce(function (t, c) { return t + (c.idees || []).length; }, 0);
            return (
              '<button type="button" class="ligne-projet" data-action="idees-projet" data-cle="' +
              ech(p.cle) + '" style="--teinte:' + ech(p.couleur || '#8A8F94') + '">' +
              '<span class="ligne-projet-nom">' + ech(p.nom) + '</span>' +
              '<span class="ligne-projet-compte">' + nb + '</span>' +
              '</button>'
            );
          })
          .join('') +
        '</section>'
      );
    }

    var projet = S.backlogs.filter(function (p) { return p.cle === S.ideeProjet; })[0];
    if (!projet) {
      S.ideeProjet = null;
      return ecranIdees();
    }
    var categories = Core.categoriesDe(projet) || [];
    return (
      bandeau +
      '<section class="bloc">' +
      '<button type="button" class="bouton bouton-doux" data-action="idees-retour">← Tous les projets</button>' +
      '<h2 class="titre-bloc titre-projet" style="--teinte:' + ech(projet.couleur || '#8A8F94') + '">' +
      ech(projet.nom) + '</h2>' +
      (categories.length === 0
        ? '<p class="explication">Ce projet n\'a pas encore de catégorie d\'idées.</p>'
        : categories
            .map(function (categorie, index) {
              var ouverte = S.categorieOuverte === index;
              var idees = categorie.idees || [];
              return (
                '<div class="colonne">' +
                '<button type="button" class="colonne-entete" data-action="idees-categorie" data-index="' + index + '"' +
                ' style="--teinte:' + ech(categorie.couleur || '#8A8F94') + '">' +
                '<span class="colonne-nom">' + ech(categorie.libelle) +
                (categorie.famille ? ' <span class="colonne-portee">' + ech(categorie.famille) + '</span>' : '') +
                '</span>' +
                '<span class="colonne-compte">' + idees.length + '</span>' +
                '<span class="colonne-fleche">' + (ouverte ? '▾' : '▸') + '</span>' +
                '</button>' +
                (ouverte
                  ? '<div class="colonne-tickets">' +
                    (idees.length === 0
                      ? '<p class="explication">Catégorie vide.</p>'
                      : idees
                          .map(function (idee, i) {
                            return (
                              '<button type="button" class="ticket" data-action="idees-carte"' +
                              ' data-categorie="' + index + '" data-index="' + i + '">' +
                              '<span class="ticket-titre">' +
                              (idee.coup_de_coeur ? '<span class="idee-coeur">★</span> ' : '') +
                              ech(idee.titre) + '</span>' +
                              '<span class="ticket-bas">' +
                              '<span class="idee-maturite idee-maturite-' + ech(idee.maturite || 'brut') + '">' +
                              libelleMaturite(idee.maturite) + '</span>' +
                              '</span>' +
                              '</button>'
                            );
                          })
                          .join('')) +
                    '</div>'
                  : '') +
                '</div>'
              );
            })
            .join('')) +
      '</section>'
    );
  }

  // -- Calques : calendrier, confirmation, détail d'un ticket, message --
  function calques() {
    var sortie = '';

    if (S.calendrier) {
      var cases = Core.grilleMois(S.calendrier.annee, S.calendrier.mois);
      // Le calendrier sert deux champs : la date de saisie de la note, ou l'échéance /
      // le jour du rendez-vous de la fiche Ticket (SPEC notes typées §4.2).
      var choisie = S.calendrier.cible === 'fiche' ? S.fiche.date_valeur : S.date;
      sortie +=
        '<div class="calque" data-action="cal-fermer">' +
        '<div class="feuille" data-stop="1">' +
        '<div class="cal-entete">' +
        '<button type="button" class="cal-fleche" data-action="cal-mois" data-delta="-1">‹</button>' +
        '<span class="cal-titre">' + Core.nomMois(S.calendrier.mois) + ' ' + S.calendrier.annee + '</span>' +
        '<button type="button" class="cal-fleche" data-action="cal-mois" data-delta="1">›</button>' +
        '</div>' +
        '<div class="cal-jours">' +
        ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (j) { return '<span class="cal-jour-nom">' + j + '</span>'; }).join('') +
        cases
          .map(function (c) {
            return (
              '<button type="button" class="cal-case' + (c.horsMois ? ' cal-hors' : '') +
              (c.iso === choisie ? ' cal-choisie' : '') + '" data-action="cal-jour" data-iso="' + c.iso + '">' +
              c.jour + '</button>'
            );
          })
          .join('') +
        '</div>' +
        '<button type="button" class="bouton bouton-doux" data-action="cal-fermer">Fermer</button>' +
        '</div></div>';
    }

    if (S.ticket) {
      sortie +=
        '<div class="calque" data-action="fermer-ticket">' +
        '<div class="feuille" data-stop="1">' +
        '<p class="ticket-colonne">' + ech(S.ticket.colonne) +
        (S.ticket.projet ? ' · ' + ech(S.ticket.projet.nom) : '') + '</p>' +
        '<h3 class="ticket-detail-titre">' + ech(S.ticket.titre) + '</h3>' +
        (S.ticket.honore ? '<p class="ticket-fait">✓ déjà fait</p>' : '') +
        (S.ticket.date_valeur ? '<p class="ticket-detail-date">' + ech(dateTicket(S.ticket)) + '</p>' : '') +
        (S.ticket.prioritaire_home ? '<p class="marque-prioritaire">Prioritaire Home</p>' : '') +
        (S.ticket.description
          // Rendu RICHE (15-08-2026) : le PC écrit puces, gras, italique, surlignage et
          // traits en texte brut ; `htmlTexteRiche` échappe tout et n'ouvre que ses
          // propres balises. Le téléphone lit, il n'écrit jamais ces marqueurs.
          ? '<div class="ticket-detail-description tr-rendu">' + Core.htmlTexteRiche(S.ticket.description) + '</div>'
          : '<p class="explication">Pas de description.</p>') +
        '<p class="explication">Lecture seule : le téléphone ne modifie jamais un backlog.</p>' +
        '<button type="button" class="bouton bouton-doux" data-action="fermer-ticket">Fermer</button>' +
        '</div></div>';
    }

    // Détail d'une idée (§4.5) — même feuille que le détail d'un ticket, lecture seule.
    if (S.idee) {
      sortie +=
        '<div class="calque" data-action="fermer-idee">' +
        '<div class="feuille" data-stop="1">' +
        '<p class="ticket-colonne">' + ech(S.idee.categorie) +
        (S.idee.famille ? ' · ' + ech(S.idee.famille) : '') + '</p>' +
        '<h3 class="ticket-detail-titre">' +
        (S.idee.coup_de_coeur ? '<span class="idee-coeur">★</span> ' : '') +
        ech(S.idee.titre) + '</h3>' +
        '<p class="idee-maturite idee-maturite-' + ech(S.idee.maturite || 'brut') + '">' +
        'Maturité : ' + libelleMaturite(S.idee.maturite) + '</p>' +
        (S.idee.description
          ? '<div class="ticket-detail-description tr-rendu">' + Core.htmlTexteRiche(S.idee.description) + '</div>'
          : '<p class="explication">Pas de description.</p>') +
        '<p class="explication">Lecture seule : le téléphone ne modifie jamais le Tableau à idées.</p>' +
        '<button type="button" class="bouton bouton-doux" data-action="fermer-idee">Fermer</button>' +
        '</div></div>';
    }

    // Accompagnement du dépôt (§5.4 : « affiche le rappel de le déposer dans le dossier
    // Drive »). Le transport est MANUEL : un message fugace ne suffit pas, ce panneau
    // reste jusqu'à ce que Julien le ferme, et il rappelle le nom exact du fichier.
    // ⚠️ **Deux variantes, une par genre d'envoi** (08-10-2026). Le panneau des notes
    // servait aussi aux courses : il annonçait « 37 notes envoyées », renvoyait à l'Accueil
    // du PC, et son « Retélécharger » refabriquait… le dernier lot de NOTES. C'est une des
    // raisons pour lesquelles Julien ne savait plus ce qu'il avait envoyé.
    if (S.depot) {
      var courses = S.depot.genre === 'courses';
      sortie +=
        '<div class="calque">' +
        '<div class="feuille" data-stop="1">' +
        '<h3 class="feuille-titre">' +
        (courses
          ? 'Envoyé au PC — ' + S.depot.nb + (S.depot.nb === 1 ? ' coche' : ' coches')
          : S.depot.nb + (S.depot.nb === 1 ? ' note envoyée' : ' notes envoyées')) +
        '</h3>' +
        '<p class="explication">Le fichier est dans tes <strong>Téléchargements</strong> :</p>' +
        '<p class="depot-fichier">' + ech(S.depot.nom) + '</p>' +
        '<ol class="depot-etapes">' +
        '<li>Ouvre l\'application <strong>Google Drive</strong>.</li>' +
        '<li>Va dans le dossier <strong>synchronisation cockpit</strong>.</li>' +
        '<li>Bouton <strong>+</strong>, puis <strong>Importer</strong>.</li>' +
        '<li>Choisis ce fichier dans tes <strong>Téléchargements</strong>.</li>' +
        (courses
          ? '<li>Sur le PC, onglet <strong>Courses</strong> : <strong>Synchroniser</strong>. ' +
            'Le PC fait la liste éphémère tout seul.</li>'
          : '<li>Sur le PC, en bas de l\'Accueil : <strong>Synchroniser</strong>, puis ' +
            '<strong>Tout importer</strong>.</li>') +
        '</ol>' +
        (courses
          ? '<p class="explication">Ta liste à faire est déjà là, dans <strong>Liste à faire</strong>.</p>'
          : '') +
        '<button type="button" class="bouton bouton-fort" data-action="depot-fait">C\'est déposé</button>' +
        '<button type="button" class="bouton bouton-doux" data-action="' +
        (courses ? 'courses-retelecharger' : 'retelecharger') + '">Retélécharger le fichier</button>' +
        '</div></div>';
    }

    // La confirmation est ajoutée EN DERNIER : elle passe donc devant tout autre calque.
    if (S.confirmation) {
      sortie +=
        '<div class="calque calque-devant">' +
        '<div class="feuille" data-stop="1">' +
        '<h3 class="feuille-titre">' + ech(S.confirmation.titre) + '</h3>' +
        '<p class="explication">' + ech(S.confirmation.texte) + '</p>' +
        '<button type="button" class="bouton bouton-fort" data-action="confirmer">' +
        ech(S.confirmation.libelle) + '</button>' +
        '<button type="button" class="bouton bouton-doux" data-action="annuler-confirmation">Annuler</button>' +
        '</div></div>';
    }

    if (S.message) {
      // Sur l'écran Écrire, le message se pose AU-DESSUS de la barre d'action collante :
      // sans quoi il la recouvrirait, juste sous le doigt.
      sortie +=
        '<div class="message message-' + S.tonMessage +
        (S.ecran === 'note' ? ' message-au-dessus' : '') + '">' + ech(S.message) + '</div>';
    }
    return sortie;
  }

  // Bandeau du projet courant (avenant A1) : collé sous les onglets, sur TOUS les écrans —
  // on sait toujours pour qui on écrit. Un appui ramène au choix du projet.
  function bandeauProjet() {
    var teinte = null;
    if (S.cible) {
      var projet = S.projets.filter(function (p) { return p.cle === S.cible; })[0];
      teinte = (projet && projet.couleur) || '#8A8F94';
    }
    return (
      '<button type="button" class="bandeau-projet' + (S.cible ? '' : ' bandeau-projet-sans') +
      '" data-action="aller-projet"' +
      (teinte ? ' style="--teinte:' + ech(teinte) + '"' : '') + '>' +
      '<span class="bandeau-projet-libelle">Projet</span>' +
      (S.cible
        ? '<span class="bandeau-projet-point" aria-hidden="true"></span><span class="bandeau-projet-nom">' + ech(S.cibleNom) + '</span>'
        : '<span class="bandeau-projet-nom">Sans projet</span>') +
      '</button>'
    );
  }

  function render() {
    var corps =
      S.ecran === 'note' ? ecranNote()
        : S.ecran === 'file' ? ecranFile()
        : S.ecran === 'liaison' ? ecranLiaison()
          : S.ecran === 'idees' ? ecranIdees()
            : S.ecran === 'courses' ? ecranCourses()
              : ecranBacklogs();
    // La position de défilement survit au re-rendu (avenant A2) : sans cela, la fermeture
    // du clavier ou un contenu un instant plus court faisait remonter la page au premier
    // appui sur « Enregistrer » ou « + Ajouter un lien ». Les remontées volontaires
    // (changement d'onglet) appellent scrollTo APRÈS render, elles gardent le dernier mot.
    var defilement = window.scrollY;
    racine().innerHTML =
      entete() +
      '<div class="colle">' + onglets() + bandeauProjet() + '</div>' +
      '<main class="contenu">' + corps + '</main>' + calques();
    window.scrollTo(0, defilement);
  }

  // ==========================================================================
  // Écran 5 : COURSES (SPEC du 18-08-2026)
  //
  // Deux sous-vues : le **Référentiel** (cochable au pouce) et la **Liste éphémère**
  // (celle qu'on tient en magasin). Rien ne part tout seul : le téléphone fabrique des
  // fichiers, Julien les dépose.
  //
  // ⚠️ **Les coches d'ici sont LOCALES jusqu'à l'envoi** (§6). Elles ne modifient pas le
  // référentiel importé : elles vivent à part, dans `S.cochesCourses`, et c'est ce qui
  // permet de les envoyer sans jamais décocher quoi que ce soit sur le PC.
  //
  // ⚠️ **Le « pris » ne voyage JAMAIS** (§6) : la liste éphémère est jetable, et deux vues
  // du même papier n'ont pas à se synchroniser.
  // ==========================================================================

  /**
   * Les articles tels que le téléphone doit les VOIR. D'ordinaire, ceux du fichier du PC.
   * ⚠️ **Après un « Tout décocher » fait ici et pas encore acquitté par le PC** (08-10-2026),
   * les coches du PC sont effacées de la vue — quantité, commentaire et lieu compris : le PC
   * va les perdre au prochain envoi, et la liste du téléphone ne doit pas les reprendre.
   * Tout ce qui lit une coche du PC passe par ici, jamais par `S.courses.articles`.
   */
  function articlesCourses() {
    var articles = S.courses ? S.courses.articles : [];
    if (!S.remiseCourses) return articles;
    return articles.map(function (a) {
      if (!a.coche) return a;
      var vierge = {};
      Object.keys(a).forEach(function (k) { vierge[k] = a[k]; });
      vierge.coche = false;
      vierge.quantite = '';
      vierge.commentaire = '';
      vierge.coche_enseigne_id = null;
      return vierge;
    });
  }

  function enregistrerRemise() {
    return Store.ecrireMeta('courses_remise', S.remiseCourses).catch(function () {});
  }

  // Les enseignes de l'instantané — le téléphone ne connaît plus aucun libellé en dur
  // depuis la migration 30 : il affiche ce que `courses.json` lui donne.
  function enseignesCourses() {
    return S.courses ? S.courses.enseignes || [] : [];
  }

  // Une coche locale, ou `null`. La carte ne contient QUE ce que le téléphone a coché
  // depuis son dernier envoi.
  function cocheLocale(uuid) {
    return S.cochesCourses[uuid] || null;
  }

  // Une coche déjà partie vers le PC, en attente de son accusé de réception, ou `null`.
  function cocheEnvoyee(uuid) {
    return S.cochesEnvoyees[uuid] || null;
  }

  // Ce que le téléphone sait d'une coche à lui — la locale d'abord, l'envoyée sinon.
  function cocheVue(uuid) {
    return cocheLocale(uuid) || cocheEnvoyee(uuid);
  }

  // La coche locale d'un article qu'on PRÉCISE, créée au besoin. Une coche déjà envoyée se
  // recopie d'abord — quantité, commentaire, enseigne —, pour qu'une précision ajoutée
  // n'efface pas celles qui étaient parties : c'est elle qui repartira, entière.
  function ouvrirCocheLocale(uuid) {
    if (S.cochesCourses[uuid]) return S.cochesCourses[uuid];
    var envoyee = cocheEnvoyee(uuid);
    var locale = { quantite: '', commentaire: '' };
    if (envoyee) {
      Object.keys(envoyee).forEach(function (k) { if (k !== 'lot') locale[k] = envoyee[k]; });
    }
    S.cochesCourses[uuid] = locale;
    return locale;
  }

  // Les coches du téléphone en une carte, pour les fonctions de `Core` qui en attendent une.
  function cochesConnues() {
    return Core.fusionCochesCourses(S.cochesEnvoyees, S.cochesCourses);
  }

  // Coché à l'écran = coché sur le PC à l'import, envoyé d'ici, OU coché ici. L'union.
  function estCoche(article) {
    return !!article.coche || !!cocheVue(article.uuid);
  }

  /**
   * La liste à faire : celle du téléphone si elle est la plus récente, celle du PC sinon.
   * ⚠️ Le choix se fait À L'IMPORT (`chargerFichierCourses`) : un fichier du PC plus
   * récent que la liste du téléphone l'efface. Ici, il n'y a donc qu'à lire.
   */
  function listeAFaire() {
    return S.listeTel || (S.courses ? S.courses.ephemere : null) || null;
  }

  // Les « pris » de CETTE liste, et d'aucune autre.
  function prisDe(uuidListe) {
    return S.prisCourses.pour === uuidListe ? S.prisCourses.articles : {};
  }

  function enregistrerEnvoyees() {
    return Store.ecrireMeta('courses_envoyees', S.cochesEnvoyees).catch(function () {});
  }

  function enregistrerListeTel() {
    return Store.ecrireMeta('courses_liste_tel', S.listeTel).catch(function () {});
  }

  function nbCochesCourses() {
    return articlesCourses().filter(function (a) {
      if (S.sourceCourses === 'repas_rapides' && !a.repas_rapide) return false;
      return estCoche(a);
    }).length;
  }

  function enregistrerCoches() {
    return Store.ecrireMeta('courses_coches', S.cochesCourses).catch(function () {});
  }

  function enregistrerVoletForce() {
    return Store.ecrireMeta('courses_volet_force', S.voletForce).catch(function () {});
  }

  /** Les deux volets de la liste à faire, une fois les bascules locales appliquées. */
  function voletsAvecBascules(eph) {
    var surPlace = (eph.volets && eph.volets.sur_place ? eph.volets.sur_place : []).slice();
    var drive = [];
    var force = S.voletForce.pour === eph.uuid ? S.voletForce.articles : {};
    (eph.volets && eph.volets.drive_en_ligne ? eph.volets.drive_en_ligne : []).forEach(
      function (l) {
        if (force[l.article_uuid]) surPlace.push(l);
        else drive.push(l);
      },
    );
    return { sur_place: surPlace, drive_en_ligne: drive };
  }

  function enregistrerPris() {
    return Store.ecrireMeta('courses_pris', S.prisCourses).catch(function () {});
  }

  function ecranCourses() {
    if (!S.courses) {
      return (
        '<section class="bloc">' +
        '<h2 class="titre-bloc">Courses</h2>' +
        '<p class="explication">Le référentiel des courses n\'est pas encore là. Reçois-le du ' +
        'PC : <strong>' + ech(Core.NOM_FICHIER_PC) + '</strong>, dans le dossier ' +
        '« synchronisation cockpit » de Google Drive.</p>' +
        boutonImportCourses() +
        '</section>'
      );
    }
    return (
      blocEnteteCourses() +
      (S.vueCourses === 'ephemere' ? vueEphemereTelephone() : vueReferentielCourses())
    );
  }

  function boutonImportCourses() {
    if (S.liaison) return boutonEchanger('Recevoir maintenant');
    return (
      '<button type="button" class="bouton bouton-fort" data-action="courses-importer">' +
      'Recevoir du PC</button>'
    );
  }

  function boutonEchanger(libelle) {
    return (
      '<button type="button" class="bouton bouton-fort" data-action="echanger"' +
      (S.echangeManuel ? ' disabled' : '') + '>' +
      (S.echangeManuel ? 'Échange en cours…' : libelle) + '</button>'
    );
  }

  function blocEnteteCourses() {
    var coches = nbCochesCourses();
    var locales = Object.keys(S.cochesCourses).length;
    return (
      '<section class="bloc bloc-courses-entete">' +
      '<p class="indicateur">Référentiel du ' + ech(Core.horodatageFr(S.courses.genere_le)) +
      ' · ' + S.courses.articles.length + ' articles</p>' +
      '<div class="courses-bascule">' +
      '<button type="button" class="bouton ' + (S.vueCourses === 'referentiel' ? 'bouton-fort' : 'bouton-doux') +
      '" data-action="courses-vue" data-cible="referentiel">Référentiel</button>' +
      '<button type="button" class="bouton ' + (S.vueCourses === 'ephemere' ? 'bouton-fort' : 'bouton-doux') +
      '" data-action="courses-vue" data-cible="ephemere">Liste à faire</button>' +
      '</div>' +
      (S.vueCourses === 'referentiel'
        ? '<div class="courses-bascule">' +
          '<button type="button" class="bouton ' + (S.sourceCourses === 'complete' ? 'bouton-fort' : 'bouton-doux') +
          '" data-action="courses-source" data-cible="complete">Liste complète</button>' +
          '<button type="button" class="bouton ' + (S.sourceCourses === 'repas_rapides' ? 'bouton-fort' : 'bouton-doux') +
          '" data-action="courses-source" data-cible="repas_rapides">Repas rapides</button>' +
          '</div>' +
          '<p class="indicateur">' + coches + (coches > 1 ? ' articles cochés' : ' article coché') +
          (locales > 0 ? ' · <strong>' + locales + ' à envoyer</strong>' : '') + '</p>'
        : '') +
      '</section>'
    );
  }

  // ---- Sous-vue 1 : le référentiel, cochable ----

  function vueReferentielCourses() {
    var filtres = {
      source: S.sourceCourses,
      requete: S.rechercheCourses,
      cochesSeulement: S.cochesSeulementCourses,
      theme: S.themeCourses,
      enseigne: S.enseigneCourses,
    };
    var retenus = Core.filtrerCourses(articlesCourses(), filtres);
    var enseignes = Core.grouperCourses(retenus, S.courses.themes, enseignesCourses());
    var deplie = enseignes.some(function (e) { return !S.replisCourses['e:' + e.cle]; });

    return (
      '<section class="bloc">' +
      '<input type="search" class="champ champ-recherche" placeholder="Chercher un article…" ' +
      'data-action="courses-recherche" value="' + ech(S.rechercheCourses) + '">' +
      '<div class="courses-filtres-tel">' +
      '<label class="courses-filtre-case"><input type="checkbox" data-action="courses-coches-seulement"' +
      (S.cochesSeulementCourses ? ' checked' : '') + '> Cochés seulement</label>' +
      '<select class="champ" data-action="courses-theme">' +
      '<option value="">Tous les thèmes</option>' +
      S.courses.themes.map(function (t) {
        return '<option value="' + ech(t.libelle) + '"' +
          (S.themeCourses === t.libelle ? ' selected' : '') + '>' + ech(t.libelle) + '</option>';
      }).join('') +
      '</select>' +
      '</div>' +
      '<div class="courses-barre-tel">' +
      '<button type="button" class="bouton bouton-doux" data-action="courses-tout-plier">' +
      (deplie ? 'Tout replier' : 'Tout déplier') + '</button>' +
      '<span class="indicateur">' + retenus.length + ' / ' + S.courses.articles.length + '</span>' +
      '</div>' +
      '</section>' +
      (enseignes.length === 0
        ? '<p class="vide">Aucun article ne correspond.</p>'
        : enseignes.map(blocEnseigneTel).join('')) +
      blocEnvoiCoches()
    );
  }

  function blocEnseigneTel(enseigne) {
    var replie = !!S.replisCourses['e:' + enseigne.cle];
    var coches = 0;
    enseigne.themes.forEach(function (t) {
      t.articles.forEach(function (a) { if (estCoche(a)) coches += 1; });
    });
    return (
      '<section class="bloc bloc-enseigne">' +
      '<button type="button" class="courses-entete-tel" data-action="courses-plier-enseigne" ' +
      'data-cible="' + ech(enseigne.cle) + '">' +
      '<span class="courses-chevron-tel">' + (replie ? '▸' : '▾') + '</span>' +
      '<span class="courses-titre-tel">' + ech(enseigne.libelle) + '</span>' +
      '<span class="courses-compte-tel">' + (coches > 0 ? '<strong>' + coches + ' ✓</strong> ' : '') +
      enseigne.total + '</span>' +
      '</button>' +
      (replie
        ? ''
        : enseigne.themes.map(function (t) {
            var jeton = 't:' + enseigne.cle + '|' + t.theme;
            var themeReplie = !!S.replisCourses[jeton];
            return (
              '<div class="courses-theme-tel">' +
              '<button type="button" class="courses-entete-theme-tel" ' +
              'data-action="courses-plier-theme" data-cible="' + ech(jeton) + '">' +
              '<span class="courses-chevron-tel">' + (themeReplie ? '▸' : '▾') + '</span>' +
              ech(t.theme) + '<span class="courses-compte-tel">' + t.articles.length + '</span>' +
              '</button>' +
              (themeReplie ? '' : t.articles.map(ligneArticleTel).join('')) +
              '</div>'
            );
          }).join('')) +
      '</section>'
    );
  }

  function ligneArticleTel(a) {
    var coche = estCoche(a);
    var locale = cocheLocale(a.uuid);
    var vue = cocheVue(a.uuid);
    var quantite = (vue && vue.quantite) || a.quantite || '';
    var commentaire = (vue && vue.commentaire) || a.commentaire || '';
    var enSaisie = S.saisieCourses === a.uuid;
    // Cochée sur le PC — ou DÉJÀ ENVOYÉE au PC (08-10-2026) — et pas ici depuis : le
    // téléphone ne peut ni la décocher ni l'enrichir par la case. Elle est donc **inerte**,
    // plutôt que d'accepter un appui sans effet. « Préciser » reste ouvert.
    var parLePc = coche && !locale;
    var envoyee = !locale && !!cocheEnvoyee(a.uuid);
    var retenue = Core.enseigneRetenue(a, cochesConnues());
    var detournee = coche && retenue !== a.enseigne_id;
    var prix = (a.prix || {})[String(retenue)] || '';
    // ⚠️ **Le volet ne se badge que quand il fait EXCEPTION** (08-09-2026) : sur 264
    // articles, la plupart suivent leur enseigne, et les marquer tous cacherait justement
    // celui qu'on veut voir. Même règle que sur le PC.
    var voletEnseigne = Core.voletDe(enseignesCourses(), a.enseigne_id);
    var voletArticle = a.volet === 'drive_en_ligne' ? 'drive_en_ligne' : 'sur_place';
    var voletAPart = voletArticle !== voletEnseigne;
    var rupture = String(a.indisponible_le || '').trim();
    return (
      '<div class="courses-article-tel' + (coche ? ' coche' : '') + '">' +
      // Grosse case, cible large : c'est un pouce qui coche, pas une souris.
      '<button type="button" class="courses-case-tel' + (coche ? ' cochee' : '') +
      (parLePc ? ' cochee-pc' : '') + '" ' +
      (parLePc ? 'disabled ' : '') +
      'data-action="courses-cocher" data-cible="' + ech(a.uuid) + '" ' +
      'aria-label="' + (envoyee ? 'Déjà envoyée au PC : ' : parLePc ? 'Déjà cochée sur le PC : ' : 'Cocher ') +
      ech(a.nom) + '">' +
      (coche ? '✓' : '') + '</button>' +
      '<div class="courses-corps-tel">' +
      '<span class="courses-nom-tel">' + ech(a.nom) +
      (a.repas_rapide ? ' <span class="badge-genre">rapide</span>' : '') +
      (rupture
        ? ' <span class="badge-genre badge-rupture">rupture ' +
          ech(Core.jourFrancaisCourses(rupture)) + '</span>'
        : '') +
      (voletAPart
        ? ' <span class="badge-genre badge-volet">' +
          (voletArticle === 'drive_en_ligne' ? 'drive' : 'sur place') + '</span>'
        : '') +
      '</span>' +
      (a.enseigne_detail ? '<span class="courses-lieu-tel">' + ech(a.enseigne_detail) + '</span>' : '') +
      (a.remarque ? '<span class="courses-remarque-tel">' + ech(a.remarque) + '</span>' : '') +
      (prix ? '<span class="courses-prix-tel">' + ech(prix) + '</span>' : '') +
      (detournee
        ? '<span class="badge-genre badge-detour">→ ' +
          ech(Core.libelleEnseigne(enseignesCourses(), retenue)) + '</span>'
        : '') +
      (coche && quantite ? '<span class="courses-quantite-tel">' + ech(quantite) + '</span>' : '') +
      (coche && commentaire ? '<span class="courses-commentaire-tel">' + ech(commentaire) + '</span>' : '') +
      (enSaisie
        ? '<div class="courses-saisie-tel">' +
          '<input type="text" class="champ" placeholder="Quantité" data-action="courses-quantite" ' +
          'data-cible="' + ech(a.uuid) + '" value="' + ech(quantite) + '">' +
          '<input type="text" class="champ" placeholder="Commentaire" data-action="courses-commentaire" ' +
          'data-cible="' + ech(a.uuid) + '" value="' + ech(commentaire) + '">' +
          // ⚠️ Le choix d'enseigne POUR CETTE COURSE. Il ne touche pas la fiche de
          // l'article — c'est la demande du 19-08-2026, et le PC tient la même règle.
          '<select class="champ" data-action="courses-enseigne" data-cible="' + ech(a.uuid) + '">' +
          '<option value="">Où : ' +
          ech(Core.libelleEnseigne(enseignesCourses(), a.enseigne_id)) + '</option>' +
          enseignesCourses()
            .filter(function (e) { return e.achetable && e.id !== a.enseigne_id; })
            .map(function (e) {
              var choisi = vue && vue.enseigne_id === e.id;
              return '<option value="' + e.id + '"' + (choisi ? ' selected' : '') + '>plutôt ' +
                ech(e.libelle) + '</option>';
            })
            .join('') +
          '</select>' +
          '<button type="button" class="bouton bouton-doux" data-action="courses-fermer-saisie">Fermer</button>' +
          '</div>'
        : '') +
      '</div>' +
      // ⚠️ **« Préciser » est À DROITE, hors du corps de la ligne.** Sous le nom, il faisait
      // grandir la ligne de 28 px à la coche — exactement ce que Julien ne veut plus voir
      // (« je ne veux pas que l'article change sa hauteur quand je clique dessus »). Ici il
      // se loge dans la hauteur qui existe déjà, tout en gardant une cible que le pouce
      // atteint. Mesuré : la ligne ne bouge pas d'un pixel.
      (coche && !enSaisie
        ? '<button type="button" class="courses-preciser-tel" data-action="courses-preciser" ' +
          'data-cible="' + ech(a.uuid) + '" aria-label="Préciser ' + ech(a.nom) + '">⋯</button>'
        : '') +
      '</div>'
    );
  }

  function blocEnvoiCoches() {
    var locales = Object.keys(S.cochesCourses).length;
    // Tout ce qui se voit coché ici — reçu du PC, envoyé, ou fait depuis : « Tout décocher »
    // retire tout depuis le 08-10-2026.
    var cochees = articlesCourses().filter(estCoche).length;
    return (
      '<section class="bloc bloc-envoi">' +
      // ⚠️ **UN seul bouton d'envoi** (08-10-2026). Il y en avait deux — « Envoyer mes
      // coches » et « Exporter la liste éphémère » —, qui fabriquaient deux fichiers
      // différents, et Julien ne savait plus ce qu'il avait envoyé. Celui-ci fait les deux
      // choses qu'il attend : la liste s'affiche ICI tout de suite, et le PC la refera de
      // son côté en recevant le fichier.
      '<h2 class="titre-bloc">Envoyer au PC</h2>' +
      '<p class="explication">Ta liste s\'affiche tout de suite dans <strong>Liste à faire</strong>. ' +
      (S.liaison ? 'Le PC la reçoit tout seul. ' : 'Le fichier se télécharge : dépose-le dans le dossier <strong>synchronisation cockpit</strong> ' +
      'de Google Drive, puis sur le PC, onglet Courses : <strong>Synchroniser</strong>. ') +
      'Un envoi ajoute ses coches à celles du PC — sauf après un « Tout décocher » fait ici.</p>' +
      (S.remiseCourses && S.remiseCourses.lots.length === 0
        ? '<p class="indicateur"><strong>Tout est décoché ici.</strong> Le PC décochera tout ' +
          'lui aussi à ton prochain envoi.</p>'
        : '') +
      '<button type="button" class="bouton bouton-fort" data-action="courses-envoyer"' +
      (locales === 0 ? ' disabled' : '') + '>' +
      (locales === 0
        ? 'Rien de neuf à envoyer'
        : 'Envoyer au PC (' + locales + (locales === 1 ? ' coche)' : ' coches)')) +
      '</button>' +
      // ⚠️⚠️ **« Tout décocher » retire TOUT depuis le 08-10-2026**, coches reçues du PC
      // comprises (« pourquoi je ne peux pas tout décocher sur le téléphone ? »). Jusque-là
      // il ne retirait que ce qui avait été fait ici : un envoi était purement additif, et
      // le téléphone n'avait aucun moyen de dire au PC « décoche ». Il en a un désormais —
      // `remise_a_zero` dans l'envoi suivant —, et le PC décoche tout avant d'ajouter.
      '<button type="button" class="bouton bouton-doux" data-action="courses-tout-decocher"' +
      (cochees === 0 ? ' disabled' : '') + '>' +
      (cochees === 0
        ? 'Rien à décocher'
        : 'Tout décocher (' + cochees + (cochees === 1 ? ' article)' : ' articles)')) +
      '</button>' +
      (S.dernierLotCourses
        ? '<p class="indicateur dernier-lot">Dernier fichier : <span class="depot-fichier">' +
          ech(S.dernierLotCourses.nom) + '</span></p>' +
          '<button type="button" class="bouton bouton-doux" data-action="courses-retelecharger">' +
          'Retélécharger ce fichier</button>'
        : '') +
      '</section>' +
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Recevoir du PC</h2>' +
      // ⚠️ Le pendant EXACT du bouton du PC « Envoyer vers le téléphone » (08-10-2026) : les
      // deux noms se répondent, et ce texte nomme l'autre, pour qu'on sache d'où ça part.
      (S.liaison
        ? '<p class="explication">Ta liste à faire, tes coches et le référentiel se mettent à ' +
          'jour tout seuls.</p>'
        : '<p class="explication">Après <strong>Envoyer vers le téléphone</strong> sur le PC : ta ' +
          'liste à faire, tes coches et le référentiel se mettent à jour ici. Choisis ' +
          '<strong>' + ech(Core.NOM_FICHIER_PC) + '</strong> dans le dossier synchronisation cockpit : ' +
          'c\'est le seul, il est toujours à jour.</p>') +
      '<p class="indicateur">Dernier fichier reçu : écrit par le PC le ' +
      ech(Core.horodatageFr(S.courses.genere_le)) + '</p>' +
      boutonImportCourses() +
      (S.liaison
        ? '<button type="button" class="bouton bouton-doux" data-action="courses-importer">' +
          'Choisir le fichier à la main</button>'
        : '') +
      '</section>'
    );
  }

  // ---- Sous-vue 2 : la liste éphémère, celle qu'on tient en magasin ----

  function vueEphemereTelephone() {
    var eph = listeAFaire();
    if (!eph) {
      return (
        '<p class="vide">Aucune liste à faire. Coche dans le Référentiel, puis ' +
        '<strong>Envoyer au PC</strong> : elle s\'affiche ici aussitôt.</p>'
      );
    }
    var volets = voletsAvecBascules(eph);
    var lignes = volets.sur_place.concat(volets.drive_en_ligne);
    var prisIci = prisDe(eph.uuid);
    var pris = lignes.filter(function (l) { return prisIci[l.article_uuid]; }).length;
    var bascules = Object.keys(
      S.voletForce.pour === eph.uuid ? S.voletForce.articles : {},
    ).length;
    // D'où vient la liste qu'on a sous les yeux : c'est la question que Julien se posait.
    var faiteIci = eph === S.listeTel;

    return (
      '<section class="bloc">' +
      '<p class="indicateur">' +
      (faiteIci ? 'Faite sur ce téléphone le ' : 'Reçue du PC — faite le ') +
      ech(Core.horodatageFr(eph.genere_le)) +
      ' · <strong>' + pris + ' / ' + lignes.length + ' pris</strong></p>' +
      (bascules > 0
        ? '<p class="explication">' + bascules +
          (bascules === 1 ? ' article passé' : ' articles passés') +
          ' du drive au magasin. <strong>Ce choix ne vaut que sur ce téléphone</strong> : ' +
          (bascules === 1 ? 'le PC garde son enseigne telle quelle.' : 'le PC garde leur enseigne telle quelle.') +
          '</p>'
        : '') +
      '</section>' +
      voletTelephone('À acheter sur place', volets.sur_place, eph.uuid) +
      voletTelephone('Drive & en ligne', volets.drive_en_ligne, eph.uuid)
    );
  }

  function voletTelephone(titre, lignes, uuidEphemere) {
    lignes = lignes || [];
    if (lignes.length === 0) return '';
    var prisIci = prisDe(uuidEphemere);
    var pris = lignes.filter(function (l) { return prisIci[l.article_uuid]; }).length;
    var groupes = [];
    lignes.forEach(function (l) {
      var lieu = l.enseigne_detail || l.enseigne_principale || '';
      var dernier = groupes[groupes.length - 1];
      if (dernier && dernier.lieu === lieu) dernier.lignes.push(l);
      else groupes.push({ lieu: lieu, lignes: [l] });
    });
    return (
      '<section class="bloc">' +
      '<h2 class="titre-bloc">' + ech(titre) +
      ' <span class="courses-compte-tel">' + pris + ' / ' + lignes.length + '</span></h2>' +
      groupes.map(function (g) {
        return (
          '<p class="courses-lieu-tel courses-lieu-titre">' + ech(g.lieu) + '</p>' +
          g.lignes.map(function (l) {
            var estPris = !!prisIci[l.article_uuid];
            var force =
              S.voletForce.pour === uuidEphemere && !!S.voletForce.articles[l.article_uuid];
            // ⚠️ Le bouton de bascule est un FRÈRE de la ligne, jamais un enfant : un
            // <button> dans un <button> n'est pas du HTML valide, et le clic partirait au
            // mauvais endroit. D'où l'enveloppe, et la même cible de 34 px que partout.
            return (
              '<div class="courses-ligne-tel' + (estPris ? ' pris' : '') + '">' +
              '<button type="button" class="courses-pris-tel' + (estPris ? ' pris' : '') + '" ' +
              'data-action="courses-pris" data-cible="' + ech(l.article_uuid) + '">' +
              '<span class="courses-case-tel' + (estPris ? ' cochee' : '') + '">' +
              (estPris ? '✓' : '') + '</span>' +
              '<span class="courses-corps-tel">' +
              '<span class="courses-nom-tel">' + ech(l.nom) +
              (force ? ' <span class="badge-genre">passé au magasin</span>' : '') +
              // ⚠️ **Un déport n'est pas un volet.** L'article est ici parce qu'il est
              // introuvable là où on le prend d'habitude, pas parce que c'est sa place :
              // sans cette marque on croirait qu'il s'achète normalement au magasin.
              (l.indisponible_le
                ? ' <span class="badge-genre badge-rupture">rupture ' +
                  ech(Core.jourFrancaisCourses(l.indisponible_le)) + '</span>'
                : '') +
              '</span>' +
              (l.quantite ? '<span class="courses-quantite-tel">' + ech(l.quantite) + '</span>' : '') +
              (l.prix ? '<span class="courses-prix-tel">' + ech(l.prix) + '</span>' : '') +
              (l.commentaire ? '<span class="courses-commentaire-tel">' + ech(l.commentaire) + '</span>' : '') +
              '</span></button>' +
              (force || titre.indexOf('Drive') === 0
                ? '<button type="button" class="courses-bascule-tel" ' +
                  'data-action="courses-basculer-volet" data-cible="' + ech(l.article_uuid) + '" ' +
                  'aria-label="' + (force ? 'Remettre ' : 'Acheter sur place : ') + ech(l.nom) +
                  '" title="' + (force ? 'Remettre au drive' : 'Je ne le trouve pas : je l\'achèterai sur place') +
                  '">' + (force ? '↩' : '🛒') + '</button>'
                : '') +
              '</div>'
            );
          }).join('')
        );
      }).join('') +
      '</section>'
    );
  }

  // ---- Import et fabrication de fichiers ----

  /**
   * Range un fichier du PC et ses conséquences dans le stockage, sans toucher à l'écran.
   * Écrit AVANT le rechargement (08-10-2026) — `charger` relit tout depuis le stockage :
   *  1. les coches envoyées que le PC dit avoir lues s'en vont : il les porte désormais
   *     lui-même, et c'est lui qui fait foi ;
   *  2. la liste faite ici cède la place à celle du PC (`Core.listeTelRemplacee`) — c'est
   *     par là que remontent les modifications faites là-bas ;
   *  3. une remise à zéro que le PC a LUE se lève : ses coches sont désormais celles du
   *     téléphone. Pas lue, elle reste — et les coches du PC restent cachées.
   */
  function poserCourses(texte, resultat) {
    var envoyees = Core.oublierEnvoyees(S.cochesEnvoyees, resultat.lots_recus);
    var bilan = {
      arrivees: Object.keys(S.cochesEnvoyees).length - Object.keys(envoyees).length,
      listeRemplacee: Core.listeTelRemplacee(S.listeTel, resultat.genere_le, resultat.lots_recus),
    };
    var remiseLevee = !!S.remiseCourses && S.remiseCourses.lots.some(function (l) {
      return resultat.lots_recus.indexOf(l) !== -1;
    });
    return Store.enregistrerReferentiel('courses', texte)
      .then(function () {
        return remiseLevee ? Store.ecrireMeta('courses_remise', null) : null;
      })
      .then(function () { return Store.ecrireMeta('courses_envoyees', envoyees); })
      .then(function () {
        return bilan.listeRemplacee ? Store.ecrireMeta('courses_liste_tel', null) : null;
      })
      .then(function () { return bilan; });
  }

  function chargerFichierCourses(fichier) {
    var lecteur = new FileReader();
    lecteur.onload = function () {
      var texte = String(lecteur.result);
      var resultat = Core.parseCourses(texte);
      if (!resultat.ok) {
        signalerErreur(resultat.erreur);
        return;
      }
      var actuel = S.courses ? S.courses.genere_le : null;
      var appliquer = function () {
        oublierEmpreinte('courses');
        poserCourses(texte, resultat)
          .then(function (bilan) {
            return charger().then(function () { return bilan; });
          })
          .then(function (bilan) {
            var arrivees = bilan.arrivees;
            signalerSucces('Reçu du PC — fichier écrit le ' +
              Core.horodatageFr(resultat.genere_le) + '.' +
              (arrivees > 0
                ? ' ' + arrivees + (arrivees === 1 ? ' coche envoyée est bien arrivée.' : ' coches envoyées sont bien arrivées.')
                : '') +
              (bilan.listeRemplacee ? ' Liste à faire : celle du PC.' : ''));
          })
          .catch(function (e) { signalerErreur(String(e.message || e)); });
      };
      // **La garde de fraîcheur existante**, mot pour mot : Drive sert parfois une copie
      // en cache, et recharger un instantané plus ancien passerait pour « ça ne se met
      // pas à jour ».
      if (actuel && resultat.genere_le < actuel) {
        S.confirmation = {
          titre: 'Ce fichier est plus ANCIEN',
          texte:
            'Le fichier choisi date du ' + Core.horodatageFr(resultat.genere_le) +
            ', alors que tu as déjà chargé celui du ' + Core.horodatageFr(actuel) + '. ' +
            "Google Drive t'a probablement donné une copie en cache : ouvre-le dans " +
            "l'application Drive, télécharge-le, puis reprends-le dans Téléchargements.",
          libelle: 'Charger quand même',
          action: appliquer,
        };
        render();
        return;
      }
      if (actuel && resultat.genere_le === actuel) {
        signaler('Courses : ce fichier est IDENTIQUE à celui déjà chargé (' +
          Core.horodatageFr(actuel) + '). Rien n\'a changé.');
        return;
      }
      appliquer();
    };
    lecteur.onerror = function () { signalerErreur('Lecture du fichier impossible.'); };
    lecteur.readAsText(fichier);
  }

  // Le lot est fabriqué AVANT la confirmation, et téléchargé DANS le geste — patron des
  // notes, repris tel quel, et pour la même raison : construit après coup, le
  // téléchargement partait trop tard pour que le navigateur l'autorise encore.
  function preparerEnvoiCoches() {
    var locales = Object.keys(S.cochesCourses).length;
    if (locales === 0) {
      signaler('Rien de neuf à envoyer.');
      return;
    }
    var maintenant = new Date();
    var lotUuid = Core.uuid();
    // ⚠️ **La liste se compose ICI, au moment d'envoyer** (08-10-2026 : « oui, dès
    // l'envoi »), à partir de tout ce que le téléphone voit coché — le PC à l'import, les
    // envois précédents, et ce qui part maintenant. Son identifiant voyage dans l'envoi :
    // le PC fera la sienne sous le même nom, et le téléphone la reconnaîtra au retour.
    var listeUuid = Core.uuid();
    var quand = Core.horodatage(maintenant);
    var liste = Core.buildEphemereTelephone(
      articlesCourses(), cochesConnues(), S.sourceCourses, listeUuid, quand, enseignesCourses(),
    );
    var lignes = liste.volets.sur_place.length + liste.volets.drive_en_ligne.length;
    // ⚠️ **Remise à zéro en attente** : l'envoi porte alors TOUT ce que le téléphone a coché
    // depuis (envoyé ou non), pas seulement les nouveautés. Le PC décoche tout, puis coche
    // exactement cela — deux envois successifs donnent donc le même résultat, dans
    // n'importe quel ordre de lecture.
    var remise = !!S.remiseCourses;
    var aEnvoyer = remise ? cochesConnues() : S.cochesCourses;
    liste.lot = lotUuid;
    S.lotCoursesPret = {
      nom: Core.cochesFilename(lotUuid, maintenant),
      json: Core.documentJson(
        Core.buildLotCoches(aEnvoyer, lotUuid, quand, S.sourceCourses, listeUuid, remise),
      ),
      nb: locales,
      lot: lotUuid,
      liste: liste,
      lignes: lignes,
    };
    // Relié au PC, un appui suffit. La question ne reste que si le PC va tout décocher.
    if (S.liaison && !remise) {
      envoyerCochesMaintenant();
      return;
    }
    S.confirmation = {
      titre: 'Envoyer au PC ?',
      texte:
        locales + (locales === 1 ? ' coche part' : ' coches partent') + ' vers le PC' +
        (S.liaison ? '. ' : ', dans un fichier à déposer dans Google Drive. ') + 'Ta liste à faire (' + lignes +
        (lignes === 1 ? ' article' : ' articles') + ') s\'affiche tout de suite ici. ' +
        (remise
          ? 'Tu as tout décoché ici : le PC va d\'abord TOUT décocher, puis cocher ' +
            'exactement ta liste.'
          : "Le PC AJOUTERA ces coches à ce qu'il a déjà — il ne décochera rien."),
      libelle: 'Envoyer',
      action: envoyerCochesMaintenant,
    };
    render();
  }

  // ⚠️ **Les coches envoyées ne disparaissent PAS de l'écran** : elles passent de « faites
  // ici » à « envoyées », restent cochées — inertes, comme celles du PC — et ne repartent
  // PLUS dans les envois suivants (08-10-2026). Elles s'en vont quand le fichier du PC dit
  // les avoir lues. Avant, elles restaient locales pour toujours et repartaient avec la
  // course suivante.
  function envoyerCochesMaintenant() {
    var pret = S.lotCoursesPret;
    S.lotCoursesPret = null;
    if (!pret) return;
    // Relié : le fichier est mis à l'abri dans la boîte d'envoi, qui le déposera — tout de
    // suite, ou au retour du réseau. Il y entre AVANT que les coches ne passent « envoyées ».
    if (S.liaison) {
      mettreDansLaBoite(pret.nom, pret.json).catch(function (e) { signalerErreur(String(e.message || e)); });
    } else if (!telecharger(pret.nom, pret.json)) {
      signalerErreur("Le téléchargement n'a pas démarré. Réessaie — rien n'est figé.");
      return;
    }
    Object.keys(S.cochesCourses).forEach(function (u) {
      var envoyee = {};
      var c = S.cochesCourses[u] || {};
      Object.keys(c).forEach(function (k) { envoyee[k] = c[k]; });
      envoyee.lot = pret.lot;
      S.cochesEnvoyees[u] = envoyee;
    });
    S.cochesCourses = {};
    S.saisieCourses = null;
    S.listeTel = pret.liste;
    // Une liste neuve : ses « pris » partent de zéro, et ceux d'avant ne la touchent pas.
    S.prisCourses = { pour: pret.liste.uuid, articles: {} };
    // La remise est PARTIE avec cet envoi : on retient lequel, pour la lever quand le PC
    // dira l'avoir lu. D'ici là, elle reste — et repart avec les envois suivants.
    if (S.remiseCourses) {
      S.remiseCourses.lots.push(pret.lot);
      enregistrerRemise();
    }
    enregistrerCoches();
    enregistrerEnvoyees();
    enregistrerListeTel();
    enregistrerPris();
    S.dernierLotCourses = { nom: pret.nom, json: pret.json, nb: pret.nb };
    Store.ecrireMeta('courses_dernier_lot', S.dernierLotCourses).catch(function () {});
    S.vueCourses = 'ephemere';
    if (S.liaison) {
      signalerSucces(pret.nb + (pret.nb === 1 ? ' coche part' : ' coches partent') + ' vers le PC.');
      window.scrollTo(0, 0);
      echanger();
      return;
    }
    S.depot = { genre: 'courses', nom: pret.nom, nb: pret.nb };
    render();
  }


  // ---- Actions ---------------------------------------------------------------


  // ---- Le champ riche : modèle ⇄ DOM ------------------------------------------
  //
  // Même architecture que sur le PC (`src/pages/projet/texteRicheDom.ts`) : **le DOM n'est
  // jamais la source de vérité**, le texte l'est. Une frappe modifie le DOM, on le RELIT ;
  // un geste d'outil se joue sur le MODÈLE puis on REPEINT et on repose le curseur.
  //
  // ⚠️ Repeindre passe par `innerHTML` du seul champ, JAMAIS par `render()` : un re-rendu
  // complet détruirait la zone, refermerait le clavier et perdrait le curseur.

  var EN_LIGNE_RICHE = {
    STRONG: 1, B: 1, EM: 1, I: 1, MARK: 1, SPAN: 1, FONT: 1, A: 1, U: 1, S: 1,
    STRIKE: 1, CODE: 1, SUB: 1, SUP: 1, SMALL: 1,
  };

  // Un seul champ riche est à l'écran à la fois : celui de la fiche, ou celui de la note.
  function champRiche() {
    return document.querySelector('.champ-riche-js');
  }

  // Range le texte là où l'écran courant l'attend. C'est le SEUL endroit qui connaît la
  // différence entre les deux champs.
  function rangerTexteRiche(champ, texte) {
    brouillonBientot();
    if (champ.dataset.cible === 'texte') S.texte = texte;
    else S.fiche.description = texte;
  }

  // Les blocs d'une ligne, dans l'ordre du texte : `htmlTexteRiche` rend une ligne par
  // <p>, <li> ou <hr>, et l'ordre du document EST l'ordre des lignes.
  function blocsRiches(champ) {
    return champ.querySelectorAll('p, li, hr');
  }

  // Les nœuds de texte d'un bloc, sans ceux de ses sous-listes.
  function textesDuBloc(bloc) {
    var sortie = [];
    (function marcher(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var enfant = n.childNodes[i];
        if (enfant.nodeType === 3) sortie.push(enfant);
        else if (enfant.nodeName !== 'UL') marcher(enfant);
      }
    })(bloc);
    return sortie;
  }

  // DOM → modèle. Accepte n'importe quelle forme, pas seulement celle qu'on a écrite :
  // une frappe, un retour arrière ou une fusion de blocs par le moteur laissent des
  // structures qu'on n'a pas voulues, et il n'est jamais question de perdre du texte.
  function lireRiche(champ, plage) {
    var lignes = [];
    var plat = '';
    var marques = [];
    var niveau = -1;
    var ouverte = false;
    var brEnAttente = false;
    var debut = null;
    var fin = null;

    function fermer() {
      if (!ouverte) return;
      lignes.push({ type: 'texte', niveau: niveau, plat: plat, marques: marques });
      ouverte = false;
      brEnAttente = false;
    }
    function ouvrir(n) {
      fermer();
      niveau = n;
      plat = '';
      marques = [];
      ouverte = true;
    }
    // Un <br> ne coupe la ligne que si du contenu le suit : le <br> de fin de bloc n'est
    // qu'un artifice d'affichage, pas une ligne de plus.
    function assurer() {
      if (brEnAttente) ouvrir(-1);
      else if (!ouverte) ouvrir(-1);
    }
    // ⚠️ `noter` n'OUVRE jamais de ligne : une ancre posée entre deux blocs créerait sinon
    // une ligne vide fantôme, et tout le texte glisserait d'un rang.
    function noter(quel, decalage) {
      var position = brEnAttente
        ? { ligne: lignes.length + 1, plat: decalage }
        : { ligne: lignes.length, plat: (ouverte ? plat.length : 0) + decalage };
      if (quel === 'debut') debut = position;
      else fin = position;
    }
    function ancre(noeud, index) {
      if (!plage) return;
      if (plage.startContainer === noeud && plage.startOffset === index) noter('debut', 0);
      if (plage.endContainer === noeud && plage.endOffset === index) noter('fin', 0);
    }
    function enfants(noeud, marque, profondeur) {
      var liste = noeud.childNodes;
      for (var i = 0; i < liste.length; i++) {
        ancre(noeud, i);
        parcourir(liste[i], marque, profondeur);
      }
      ancre(noeud, liste.length);
    }
    function parcourir(noeud, marque, profondeur) {
      if (noeud.nodeType === 3) {
        var texte = noeud.nodeValue || '';
        if (plage && plage.startContainer === noeud) {
          noter('debut', Math.min(plage.startOffset, texte.length));
        }
        if (plage && plage.endContainer === noeud) {
          noter('fin', Math.min(plage.endOffset, texte.length));
        }
        if (texte === '') return;
        assurer();
        plat += texte;
        for (var i = 0; i < texte.length; i++) {
          marques.push({ gras: marque.gras, italique: marque.italique, surligne: marque.surligne });
        }
        return;
      }
      if (noeud.nodeType !== 1) return;
      var nom = noeud.nodeName;
      if (nom === 'BR') {
        assurer();
        brEnAttente = true;
        return;
      }
      if (nom === 'HR') {
        fermer();
        lignes.push({ type: 'trait' });
        return;
      }
      if (nom === 'UL' || nom === 'OL') {
        fermer();
        enfants(noeud, marque, profondeur + 1);
        return;
      }
      if (nom === 'LI') {
        ouvrir(Math.max(0, Math.min(Core.NIVEAUX_RICHES - 1, profondeur - 1)));
        enfants(noeud, marque, profondeur);
        fermer();
        return;
      }
      if (EN_LIGNE_RICHE[nom]) {
        var suivante = {
          gras: marque.gras || nom === 'STRONG' || nom === 'B',
          italique: marque.italique || nom === 'EM' || nom === 'I',
          surligne: marque.surligne || nom === 'MARK',
        };
        enfants(noeud, suivante, profondeur);
        return;
      }
      // Tout le reste vaut bloc : paragraphe, div, titre… — une ligne ordinaire.
      ouvrir(-1);
      enfants(noeud, marque, profondeur);
      fermer();
    }

    enfants(champ, { gras: false, italique: false, surligne: false }, 0);
    fermer();
    if (!lignes.length) lignes.push({ type: 'texte', niveau: -1, plat: '', marques: [] });
    var derniere = lignes[lignes.length - 1];
    var bout = {
      ligne: lignes.length - 1,
      plat: derniere.type === 'texte' ? derniere.plat.length : 0,
    };
    return { lignes: lignes, debut: debut || fin || bout, fin: fin || debut || bout };
  }

  // Repeint le champ à partir du modèle, et repose le curseur là où le geste l'a laissé.
  function peindreRiche(lignes, debut, fin) {
    var champ = champRiche();
    if (!champ) return;
    var texte = Core.ecrireModeleRiche(lignes);
    champ.innerHTML = Core.htmlTexteRiche(texte);
    champ.classList.toggle('saisie-riche-vide', texte === '');
    var blocs = blocsRiches(champ);
    function accrocher(position) {
      var rang = Math.max(0, Math.min(blocs.length - 1, position.ligne));
      // Un trait ne porte pas de curseur : on se rabat sur le bloc suivant, puis le précédent.
      while (rang < blocs.length && blocs[rang].nodeName === 'HR') rang += 1;
      while (rang >= blocs.length || (blocs[rang] && blocs[rang].nodeName === 'HR')) rang -= 1;
      var bloc = blocs[rang];
      if (!bloc) return null;
      var textes = textesDuBloc(bloc);
      var reste = rang === position.ligne ? position.plat : 0;
      for (var i = 0; i < textes.length; i++) {
        var taille = textes[i].nodeValue.length;
        if (reste <= taille) return { noeud: textes[i], decalage: reste };
        reste -= taille;
      }
      return { noeud: bloc, decalage: 0 };
    }
    var a = accrocher(debut);
    var b = accrocher(fin);
    var selection = window.getSelection();
    if (!a || !b || !selection) return;
    try {
      var plage = document.createRange();
      plage.setStart(a.noeud, a.decalage);
      plage.setEnd(b.noeud, b.decalage);
      selection.removeAllRanges();
      selection.addRange(plage);
    } catch (e) {
      /* une position impossible ne doit jamais casser la saisie */
    }
  }

  function etatRiche() {
    var champ = champRiche();
    if (!champ) return null;
    var selection = window.getSelection();
    var plage = null;
    if (selection && selection.rangeCount) {
      var p = selection.getRangeAt(0);
      if (champ.contains(p.startContainer) && champ.contains(p.endContainer)) plage = p;
    }
    var lu = lireRiche(champ, plage);
    var bornes = Core.ordonnerRiche(
      Core.bornerRiche(lu.lignes, lu.debut),
      Core.bornerRiche(lu.lignes, lu.fin)
    );
    return { lignes: lu.lignes, debut: bornes[0], fin: bornes[1] };
  }

  // Un geste d'outil : on lit, on transforme, on repeint, on met l'état à jour.
  function gesteRiche(transformer) {
    var courant = etatRiche();
    if (!courant) return;
    var suite = transformer(courant);
    if (!suite) return;
    rangerTexteRiche(champRiche(), Core.ecrireModeleRiche(suite.lignes));
    peindreRiche(
      suite.lignes,
      Core.bornerRiche(suite.lignes, suite.debut),
      Core.bornerRiche(suite.lignes, suite.fin)
    );
  }

  function outilRicheAgir(cle) {
    if (cle === 'puce') {
      gesteRiche(function (c) { return Core.basculerPuceRiche(c.lignes, c.debut, c.fin); });
    } else if (cle === 'niveau-plus') {
      gesteRiche(function (c) { return Core.decalerRiche(c.lignes, c.debut, c.fin, 1); });
    } else if (cle === 'niveau-moins') {
      gesteRiche(function (c) { return Core.decalerRiche(c.lignes, c.debut, c.fin, -1); });
    } else if (cle === 'gras' || cle === 'italique' || cle === 'surligne') {
      gesteRiche(function (c) { return Core.basculerStyleRiche(c.lignes, c.debut, c.fin, cle); });
    } else if (cle === 'trait') {
      gesteRiche(function (c) { return Core.insererTraitRiche(c.lignes, c.debut, c.fin); });
    }
  }


  // Le champ riche suit déjà la frappe (écouteur `input`) ; on le relit quand même avant
  // tout re-rendu — c'est la ceinture, et elle ne coûte rien.
  function lireSaisie() {
    var riche = champRiche();
    if (riche) rangerTexteRiche(riche, Core.ecrireModeleRiche(lireRiche(riche, null).lignes));
  }

  function enregistrer() {
    lireSaisie();
    if (S.genre === 'ticket' || S.genre === 'idee') {
      enregistrerTypee();
      return;
    }
    if (Core.noteVide(S.texte)) {
      signalerErreur('Note vide : écris quelque chose avant d\'enregistrer.');
      return;
    }
    if (!Core.dateValide(S.date)) {
      signalerErreur('Date invalide.');
      return;
    }
    Store.demanderPersistance();
    if (S.edition) {
      Store.modifierNote(S.edition, {
        texte: S.texte,
        date: S.date,
        cible: S.cible,
        cible_nom: S.cibleNom,
        // Une note typée re-enregistrée en note libre le redevient VRAIMENT (§4.4).
        genre: 'note',
        charge: null,
      })
        .then(function () {
          S.edition = null;
          remiseAZero();
          poserSucces('Note modifiée — ' + (S.liaison ? 'elle part vers le PC.' : 'elle est dans la File.'));
          return charger().then(echanger);
        })
        .catch(function (e) { signalerErreur(String(e.message || e)); });
      return;
    }
    Store.prochaineSeq()
      .then(function (seq) {
        return Store.ajouterNote({
          uuid: Core.uuid(),
          texte: S.texte,
          date: S.date,
          cible: S.cible,
          cible_nom: S.cibleNom,
          cree_le: Core.horodatage(),
          seq: seq,
        });
      })
      .then(function () {
        remiseAZero();
        poserSucces('Note enregistrée — ' + (S.liaison ? 'elle part vers le PC.' : 'dans la File, prête à envoyer.'));
        demanderNotification();
        return charger().then(echanger);
      })
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  // Enregistre un ticket ou une idée (SPEC notes typées §4.2-§4.3) : validation aux
  // invariants du Cockpit, charge conforme au contrat, texte APLATI (D13). Un ticket ou
  // une idée exige un projet (D1) — le garde-fou est revérifié ici, pas seulement grisé.
  function enregistrerTypee() {
    if (!S.cible) {
      signalerErreur('Choisis un projet : un ' + (S.genre === 'ticket' ? 'ticket' : 'idée') +
        ' vise toujours un projet.');
      return;
    }
    var erreur = S.genre === 'ticket'
      ? Core.validerFicheTicket(S.fiche)
      : Core.validerFicheIdee(S.fiche);
    if (erreur) {
      signalerErreur(erreur);
      return;
    }
    if (!Core.dateValide(S.date)) {
      signalerErreur('Date invalide.');
      return;
    }
    var genre = S.genre;
    var charge = genre === 'ticket' ? Core.chargeTicket(S.fiche) : Core.chargeIdee(S.fiche);
    var texte = Core.texteDe(S.fiche);
    var fait = genre === 'ticket' ? 'Ticket' : 'Idée';
    Store.demanderPersistance();
    if (S.edition) {
      Store.modifierNote(S.edition, {
        texte: texte,
        date: S.date,
        cible: S.cible,
        cible_nom: S.cibleNom,
        genre: genre,
        charge: charge,
      })
        .then(function () {
          S.edition = null;
          remiseAZero();
          poserSucces(fait + (genre === 'idee' ? ' modifiée' : ' modifié') + (S.liaison ? ' — en route vers le PC.' : ' — dans la File.'));
          return charger().then(echanger);
        })
        .catch(function (e) { signalerErreur(String(e.message || e)); });
      return;
    }
    Store.prochaineSeq()
      .then(function (seq) {
        return Store.ajouterNote({
          uuid: Core.uuid(),
          texte: texte,
          date: S.date,
          cible: S.cible,
          cible_nom: S.cibleNom,
          cree_le: Core.horodatage(),
          seq: seq,
          genre: genre,
          charge: charge,
        });
      })
      .then(function () {
        remiseAZero();
        poserSucces(
          fait + (genre === 'idee' ? ' enregistrée' : ' enregistré') +
          (S.liaison
            ? ' — en route vers le PC.'
            : ' — dans la File, prêt' + (genre === 'idee' ? 'e' : '') + ' à envoyer.'),
        );
        demanderNotification();
        return charger().then(echanger);
      })
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  // Y a-t-il un travail en cours qu'ouvrir une autre note détruirait ? La saisie libre,
  // ou une fiche typée dont le titre, la description ou un lien porte quelque chose.
  // (On ne compte pas la maturité ni la position : leurs valeurs par défaut ne sont pas
  // du travail.) Une édition DÉJÀ ouverte ne compte pas non plus — on la remplace.
  function saisieEnCours() {
    lireSaisie();
    if (S.edition !== null) return false;
    if (S.genre === 'note') return !Core.noteVide(S.texte);
    var f = S.fiche;
    return (
      String(f.titre || '').trim() !== '' ||
      String(f.description || '').trim() !== '' ||
      Core.liensPropres(f.liens).length > 0
    );
  }

  // Ouvre une note de la file dans son formulaire. Extrait pour être appelable depuis la
  // confirmation d'abandon comme directement.
  function ouvrirEnEdition(note) {
    S.edition = note.uuid;
    S.texte = note.texte;
    S.date = note.date;
    S.cible = note.cible;
    S.cibleNom = note.cible_nom || '';
    // Une note typée rouvre SON formulaire, charge pré-remplie (§4.4).
    if (note.genre === 'ticket' || note.genre === 'idee') {
      S.genre = note.genre;
      S.fiche = Core.ficheDepuisCharge(note.genre, note.charge);
    } else {
      S.genre = 'note';
      S.fiche = Core.ficheVierge();
    }
    S.ecran = 'note';
    render();
    window.scrollTo(0, 0);
  }

  // Après un enregistrement : le texte et la fiche repartent à vide, la date à aujourd'hui,
  // le sélecteur REVIENT à « Note » (D5) — et le PROJET est conservé (on note souvent
  // plusieurs choses de suite sur le même sujet).
  function remiseAZero() {
    S.texte = '';
    S.date = Core.dateISO();
    S.genre = 'note';
    S.fiche = Core.ficheVierge();
    enregistrerBrouillon();
  }

  // Notification locale « X notes à envoyer » (avenant A8). Sans serveur — doctrine : le
  // téléphone ne reçoit rien appli fermée —, elle ne peut PAS naître application fermée : elle se
  // pose et se met à jour quand l'application est OUVERTE, et une fois posée elle RESTE
  // dans la barre du téléphone jusqu'à ce que la file soit vidée. Silencieuse, une seule
  // (même `tag`), fermée d'elle-même à l'envoi.
  function mettreAJourNotificationEnvoi() {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
    if (Notification.permission !== 'granted') return;
    navigator.serviceWorker
      .getRegistration()
      .then(function (enregistrement) {
        if (!enregistrement || typeof enregistrement.showNotification !== 'function') {
          S.diagnosticNotif = 'service worker sans showNotification';
          return;
        }
        // Relié et sans souci, ce qui attend part dans la seconde : rien à rappeler.
        var nb = S.liaison && !S.echange.echec ? 0 : nbEnAttente();
        if (nb === 0) {
          enregistrement.getNotifications({ tag: 'cockpit-notes-a-envoyer' }).then(function (posees) {
            posees.forEach(function (n) { n.close(); });
          });
          S.diagnosticNotif = 'file vide — aucune notification à poser';
          return;
        }
        return enregistrement
          .showNotification('Notes Cockpit', {
            body: nb === 1
              ? "1 note attend d'être envoyée au PC."
              : nb + " notes attendent d'être envoyées au PC.",
            tag: 'cockpit-notes-a-envoyer',
            icon: './icon.svg',
            badge: './icon.svg',
            // `requireInteraction` : sur les plateformes qui l'honorent, la notification
            // ne s'efface pas toute seule. `silent` a été RETIRÉ (06-08-2026, second
            // avenant) : sur Android, une notification silencieuse est reléguée en
            // priorité basse et peut ne jamais apparaître dans la barre.
            requireInteraction: true,
            renotify: false,
          })
          .then(function () {
            S.diagnosticNotif = 'notification posée pour ' + nb + ' note(s)';
          })
          .catch(function (e) {
            S.diagnosticNotif = 'refus du système : ' + String((e && e.message) || e);
          });
      })
      .catch(function (e) {
        S.diagnosticNotif = 'service worker indisponible : ' + String((e && e.message) || e);
      });
  }

  // La permission se demande sur un GESTE — le premier enregistrement, ou le bouton du
  // bloc « Notifications » de la File. Refusée : plus jamais redemandée (le navigateur
  // s'en charge), et tout le reste fonctionne sans elle.
  function demanderNotification() {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'default') {
      Notification.requestPermission()
        .then(function () {
          mettreAJourNotificationEnvoi();
          render();
        })
        .catch(function () {});
    } else {
      mettreAJourNotificationEnvoi();
    }
  }

  // Ce que l'application sait VRAIMENT de l'état des notifications (second avenant) :
  // affiché dans la File, pour qu'un défaut se lise sur le téléphone au lieu de se
  // deviner. Aucun réseau, aucune donnée sortante — juste des états locaux.
  function etatNotifications() {
    if (!('Notification' in window)) return { cle: 'absent', texte: 'Ce navigateur ne sait pas afficher de notification.' };
    if (!('serviceWorker' in navigator)) return { cle: 'absent', texte: 'Service worker indisponible : notifications impossibles.' };
    if (Notification.permission === 'denied') {
      return {
        cle: 'refuse',
        texte: 'Refusées pour cette application. Ouvre les réglages du navigateur (ou de la PWA) ' +
          'et autorise les notifications pour ce site, puis reviens ici.',
      };
    }
    if (Notification.permission === 'default') {
      return { cle: 'a-autoriser', texte: "Pas encore autorisées : appuie sur le bouton ci-dessous." };
    }
    return { cle: 'ok', texte: 'Autorisées.' };
  }

  // Renvoie `true` si le téléchargement a pu être déclenché. **À appeler SYNCHRONEMENT
  // dans le geste de l'utilisateur** : Android Chrome bloque, sans un mot, un
  // téléchargement lancé depuis une suite asynchrone (le geste n'est plus « actif »).
  function telecharger(nom, contenu) {
    try {
      var blob = new Blob([contenu], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var lien = document.createElement('a');
      lien.href = url;
      lien.download = nom;
      lien.rel = 'noopener';
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return true;
    } catch (e) {
      return false;
    }
  }

  // Fabrique le lot **avant** d'ouvrir la confirmation. Au moment du « Confirmer », il ne
  // reste plus qu'à télécharger — synchroniquement, dans le geste. C'est ce qui manquait :
  // le lot se construisait après deux lectures d'IndexedDB, et le téléchargement partait
  // trop tard pour que le navigateur l'autorise encore.
  function preparerEnvoi(portee) {
    (portee === 'tout' ? Store.tout() : Store.enAttente())
      .then(function (notes) {
        if (notes.length === 0) {
          signaler('Rien à envoyer.');
          return;
        }
        var maintenant = new Date();
        var lotUuid = Core.uuid();
        var lot = Core.buildLot(notes, lotUuid, Core.horodatage(maintenant));
        S.lotPret = {
          nom: Core.lotFilename(lotUuid, maintenant),
          json: Core.lotJson(lot),
          uuid: lotUuid,
          uuids: notes.map(function (n) { return n.uuid; }),
          envoye_le: Core.horodatage(maintenant),
          nb: notes.length,
        };
        S.confirmation = {
          titre: portee === 'tout' ? 'Tout renvoyer ?' : 'Envoyer vers le PC ?',
          texte:
            portee === 'tout'
              ? 'Toutes les notes, envoyées comprises (' + notes.length + '), repartiront dans un ' +
                "seul fichier. C'est l'outil de réparation après une restauration de sauvegarde du " +
                'PC : le PC ne créera jamais de doublon.'
              : notes.length + (notes.length === 1 ? ' note va être mise' : ' notes vont être mises') +
                ' dans un fichier à déposer dans le dossier Google Drive. Une fois envoyées, elles ' +
                'seront figées.',
          libelle: portee === 'tout' ? 'Tout renvoyer' : 'Envoyer',
          action: portee === 'tout' && S.liaison ? renvoyerParRelais : envoyerMaintenant,
        };
        render();
      })
      .catch(function (e) { signaler(String(e.message || e)); });
  }

  // « Tout renvoyer », relié : le lot part par le relais. Rien n'est marqué ici — les notes
  // encore en attente partiront par leur propre chemin, et le PC ne prend rien deux fois.
  function renvoyerParRelais() {
    var pret = S.lotPret;
    S.lotPret = null;
    if (!pret) return;
    S.dernierLot = { nom: pret.nom, json: pret.json, envoye_le: pret.envoye_le, nb: pret.nb };
    Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
    mettreDansLaBoite(pret.nom, pret.json)
      .then(echangerMaintenant)
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  // Le geste : télécharger d'abord, marquer ensuite. **On ne marque JAMAIS une note comme
  // envoyée si le fichier n'est pas parti** — sinon elle serait figée sans exister nulle part.
  function envoyerMaintenant() {
    var pret = S.lotPret;
    S.lotPret = null;
    if (!pret) return;
    if (!telecharger(pret.nom, pret.json)) {
      signalerErreur("Le téléchargement n'a pas démarré. Rien n'a été marqué comme envoyé — réessaie.");
      return;
    }
    S.dernierLot = { nom: pret.nom, json: pret.json, envoye_le: pret.envoye_le, nb: pret.nb };
    Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
    Store.marquerEnvoyees(pret.uuids, pret.uuid, pret.envoye_le)
      .then(charger)
      .then(function () {
        S.depot = { nom: pret.nom, nb: pret.nb };
        render();
      })
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  function chargerFichierReferentiel(fichier) {
    var lecteur = new FileReader();
    lecteur.onload = function () {
      var texte = String(lecteur.result);
      var resultat = Core.parseReferentiel(texte);
      if (!resultat.ok) {
        signalerErreur(resultat.erreur);
        return;
      }
      var nom = resultat.genre === 'projets' ? 'Projets' : 'Backlogs';
      var actuel = resultat.genre === 'projets' ? S.projetsGenereLe : S.backlogsGenereLe;

      var appliquer = function () {
        oublierEmpreinte(resultat.genre);
        Store.enregistrerReferentiel(resultat.genre, texte)
          .then(charger)
          .then(function () {
            signalerSucces(nom + ' mis à jour — instantané du ' + Core.horodatageFr(resultat.genere_le) + '.');
          })
          .catch(function (e) { signalerErreur(String(e.message || e)); });
      };

      // **Garde-fou du transport.** Google Drive sert parfois, sur le téléphone, une copie
      // en CACHE du fichier : on rechargeait alors un instantané plus ancien que celui déjà
      // en place, silencieusement, et l'écran semblait « ne pas se mettre à jour ». Les
      // horodatages `AAAA-MM-JJ HH:MM:SS` se comparent directement comme des chaînes.
      if (actuel && resultat.genere_le < actuel) {
        S.confirmation = {
          titre: 'Ce fichier est plus ANCIEN',
          texte:
            'Le fichier choisi date du ' + Core.horodatageFr(resultat.genere_le) +
            ', alors que tu as déjà chargé celui du ' + Core.horodatageFr(actuel) + '. ' +
            "Google Drive t'a probablement donné une copie en cache : ouvre-le dans " +
            "l'application Drive, télécharge-le, puis reprends-le dans Téléchargements.",
          libelle: 'Charger quand même',
          action: appliquer,
        };
        render();
        return;
      }
      if (actuel && resultat.genere_le === actuel) {
        signaler(
          nom + ' : ce fichier est IDENTIQUE à celui déjà chargé (' +
          Core.horodatageFr(actuel) + '). Drive t\'a redonné la même copie — rien n\'a changé.',
        );
        return;
      }
      appliquer();
    };
    lecteur.onerror = function () { signalerErreur('Lecture du fichier impossible.'); };
    lecteur.readAsText(fichier);
  }

  // ---- Les échanges automatiques avec le PC (23-12-2026) -----------------------
  //
  // Le téléphone parle à UN relais : un petit script privé, qui ne fait
  // que déposer et rendre les mêmes fichiers qu'avant, dans le même dossier Drive.
  //
  // À ne pas défaire :
  //  - une note n'est marquée envoyée qu'APRÈS le « ok » du relais ;
  //  - rien ne se redessine pendant une frappe, sous un calque ou sous un doigt : ce qui
  //    arrive attend dans `S.recu` (le reste de l'écran perdrait le curseur ou le clic) ;
  //  - un échec ne montre jamais de fenêtre : il se lit dans l'en-tête et dans la File.

  // Mesuré le 23-12-2026 : Drive met 10 à 20 s à monter un fichier du PC, un passage à vide
  // 1,5 s. Plus court ne ferait que répéter la question.
  var INTERVALLE = 15000;
  var DELAI_MAX = 45000;
  var FICHIERS_PC = { projets: 'projets.json', backlogs: 'backlogs.json', courses: Core.NOM_FICHIER_PC };
  // Refus qui ne passeront jamais, même en réessayant.
  var REFUS_DEFINITIFS = ['nom refusé', 'format refusé', 'taille refusée', 'contenu illisible'];

  function erreurRelais(message, sorte) {
    var e = new Error(message);
    e.refus = sorte === 'refus';
    e.definitif = sorte === 'definitif';
    return e;
  }

  function appelRelais(liaison, corps) {
    var arret = new AbortController();
    var minuterie = setTimeout(function () { arret.abort(); }, DELAI_MAX);
    var envoi = { cle: liaison.cle };
    Object.keys(corps).forEach(function (k) { envoi[k] = corps[k]; });
    return fetch(liaison.url, {
      method: 'POST',
      // `text/plain` : pas de pré-requête, que les applications Web Google refusent.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(envoi),
      redirect: 'follow',
      cache: 'no-store',
      signal: arret.signal,
    })
      .then(function (r) { return r.text(); })
      .catch(function () { throw erreurRelais('Pas de réseau, ou relais injoignable.'); })
      .then(function (texte) {
        clearTimeout(minuterie);
        var rep = null;
        try { rep = JSON.parse(texte); } catch (e) { rep = null; }
        if (rep && rep.ok === true) return rep;
        var motif = (rep && rep.erreur) || 'réponse inattendue';
        if (motif === 'refusé') throw erreurRelais('Le relais refuse ce code de liaison.', 'refus');
        throw erreurRelais('Le relais a répondu : ' + motif + '.',
          REFUS_DEFINITIFS.indexOf(motif) !== -1 ? 'definitif' : '');
      }, function (e) {
        clearTimeout(minuterie);
        throw e;
      });
  }

  function noterEchange(erreur) {
    if (erreur) {
      S.echange = { ok_le: S.echange.ok_le, echec: erreur.message, refus: !!erreur.refus };
    } else {
      S.echange = { ok_le: Core.horodatage() };
    }
    Store.ecrireMeta('echange', S.echange).catch(function () {});
  }

  // Un seul échange à la fois ; une demande arrivée pendant ce temps en prévoit un autre.
  var echangeEnCours = null;
  var encoreUn = false;

  function echanger() {
    if (!S.liaison || !S.pret) return Promise.resolve(false);
    if (echangeEnCours) {
      encoreUn = true;
      return echangeEnCours;
    }
    encoreUn = false;
    echangeEnCours = viderBoite()
      .then(envoyerNotes)
      .then(recevoir)
      .then(function () {
        noterEchange(null);
        return true;
      })
      .catch(function (e) {
        noterEchange(e);
        return false;
      })
      .then(function (reussi) {
        echangeEnCours = null;
        poserRecu();
        rafraichirEtat();
        mettreAJourNotificationEnvoi();
        if (encoreUn && reussi) setTimeout(echanger, 0);
        return reussi;
      });
    return echangeEnCours;
  }

  // Les fichiers en attente de dépôt, dans l'ordre. Un fichier que le relais refusera
  // toujours est retiré : il bloquerait tout ce qui le suit. Il reste dans « Dernier fichier ».
  function viderBoite() {
    if (S.boite.length === 0) return Promise.resolve();
    var suivant = S.boite[0];
    var souci = null;
    return appelRelais(S.liaison, { action: 'deposer', nom: suivant.nom, contenu: suivant.json })
      .catch(function (e) {
        if (!e.definitif) throw e;
        souci = e;
      })
      .then(function () {
        S.boite = S.boite.filter(function (f) { return f.nom !== suivant.nom; });
        return Store.ecrireMeta('boite_envoi', S.boite);
      })
      .then(function () {
        if (souci) throw souci;
        return viderBoite();
      });
  }

  function mettreDansLaBoite(nom, json) {
    S.boite.push({ nom: nom, json: json });
    return Store.ecrireMeta('boite_envoi', S.boite);
  }

  // ⚠️ La note ouverte en modification ne part pas : elle partirait avec son ancien texte,
  // puis se figerait, et la correction en cours n'aurait plus où aller.
  function envoyerNotes() {
    return Store.enAttente().then(function (notes) {
      notes = notes.filter(function (n) { return n.uuid !== S.edition; });
      if (notes.length === 0) return null;
      var maintenant = new Date();
      var quand = Core.horodatage(maintenant);
      var lotUuid = Core.uuid();
      var nom = Core.lotFilename(lotUuid, maintenant);
      var json = Core.lotJson(Core.buildLot(notes, lotUuid, quand));
      var uuids = notes.map(function (n) { return n.uuid; });
      uuids.forEach(function (u) { S.enVol[u] = true; });
      return appelRelais(S.liaison, { action: 'deposer', nom: nom, contenu: json })
        .then(function () { return Store.marquerEnvoyees(uuids, lotUuid, quand); })
        .then(function () {
          S.dernierLot = { nom: nom, json: json, envoye_le: quand, nb: uuids.length };
          Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
          return Store.listerNotes();
        })
        .then(function (toutes) {
          S.notes = toutes;
          S.enVol = {};
        }, function (e) {
          S.enVol = {};
          throw e;
        });
    });
  }

  function recevoir() {
    var demande = {};
    Object.keys(FICHIERS_PC).forEach(function (genre) {
      demande[FICHIERS_PC[genre]] =
        (S.recu[genre] ? S.recu[genre].empreinte : S.empreintes[genre]) || '';
    });
    return appelRelais(S.liaison, { action: 'lire', fichiers: demande }).then(function (rep) {
      var illisible = null;
      Object.keys(FICHIERS_PC).forEach(function (genre) {
        var f = (rep.fichiers || {})[FICHIERS_PC[genre]];
        if (!f || f.etat !== 'nouveau') return;
        var lu = genre === 'courses' ? Core.parseCourses(f.contenu) : Core.parseReferentiel(f.contenu);
        if (!lu.ok) illisible = lu.erreur;
        else S.recu[genre] = { texte: f.contenu, empreinte: f.empreinte };
      });
      if (illisible) throw erreurRelais(illisible);
    });
  }

  // Un fichier choisi à la main prend la place : le relais redira le sien au prochain échange.
  function oublierEmpreinte(genre) {
    S.empreintes[genre] = '';
    delete S.recu[genre];
    Store.ecrireMeta('empreintes', S.empreintes).catch(function () {});
  }

  // Est-on en train de faire quelque chose qu'un redessin casserait ?
  var dernierGeste = 0;
  function ecranOccupe() {
    if (S.confirmation || S.depot || S.calendrier || S.ticket || S.idee || S.selection) return true;
    if (Date.now() - dernierGeste < 1200) return true;
    var a = document.activeElement;
    return !!(a && racine().contains(a) &&
      (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)));
  }

  // Pose ce qui est arrivé, dès que l'écran est libre.
  var minuteurRecu = null;
  function poserRecu() {
    var genres = Object.keys(S.recu);
    if (genres.length === 0) return;
    if (ecranOccupe()) {
      if (!minuteurRecu) {
        minuteurRecu = setTimeout(function () {
          minuteurRecu = null;
          poserRecu();
        }, 1500);
      }
      return;
    }
    var recu = S.recu;
    S.recu = {};
    genres
      .reduce(function (suite, genre) {
        return suite
          .then(function () {
            return genre === 'courses'
              ? poserCourses(recu[genre].texte, Core.parseCourses(recu[genre].texte))
              : Store.enregistrerReferentiel(genre, recu[genre].texte);
          })
          .then(function () { S.empreintes[genre] = recu[genre].empreinte; });
      }, Promise.resolve())
      .then(function () { return Store.ecrireMeta('empreintes', S.empreintes); })
      .then(charger)
      .catch(function (e) { noterEchange(e); rafraichirEtat(); });
  }

  // L'en-tête se remplace seul : il ne porte ni champ ni bouton, même en pleine frappe.
  function rafraichirEtat() {
    var ancien = racine().querySelector('.entete');
    if (ancien) ancien.outerHTML = entete();
    if (S.ecran === 'file' && !ecranOccupe()) render();
  }

  // Le geste « Échanger maintenant » : le seul qui réponde par un message.
  function echangerMaintenant() {
    S.echangeManuel = true;
    render();
    (echangeEnCours || Promise.resolve())
      .then(echanger)
      .then(function (reussi) {
        S.echangeManuel = false;
        if (reussi) signalerSucces('À jour avec le PC.');
        else signalerErreur(S.echange.echec || 'Échange impossible.');
      });
  }

  function relier() {
    var lu = Core.parseCodeLiaison(S.codeSaisi);
    if (!lu.ok) {
      signalerErreur(lu.erreur);
      return;
    }
    var liaison = { url: lu.url, cle: lu.cle };
    S.echangeManuel = true;
    render();
    appelRelais(liaison, { action: 'lire', fichiers: {} })
      .then(function () { return Store.ecrireMeta('liaison', liaison); })
      .then(function () {
        S.liaison = liaison;
        S.codeSaisi = '';
        S.echange = {};
        S.ecran = 'file';
        Store.demanderPersistance();
        echangerMaintenant();
      })
      .catch(function (e) {
        S.echangeManuel = false;
        signalerErreur(String(e.message || e));
      });
  }

  function oublierLiaison() {
    Store.ecrireMeta('liaison', null)
      .then(function () {
        S.liaison = null;
        S.ecran = 'file';
        signaler('Liaison oubliée : les échanges se font à nouveau par fichier.');
      })
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  // ---- Le brouillon : rien de tapé ne se perd (23-12-2026) ---------------------
  //
  // Ce qui est en cours d'écriture est recopié dans le stockage au fil de la frappe, et
  // remis à l'ouverture. `null` quand il n'y a rien : c'est ce qui l'efface.
  var brouillonEcrit = 'null';
  var minuteurBrouillon = null;

  function enregistrerBrouillon() {
    if (minuteurBrouillon) {
      clearTimeout(minuteurBrouillon);
      minuteurBrouillon = null;
    }
    if (!S.pret) return;
    var f = S.fiche;
    var rempli = S.edition !== null || !Core.noteVide(S.texte) ||
      String(f.titre || '').trim() !== '' || String(f.description || '').trim() !== '' ||
      Core.liensPropres(f.liens).length > 0;
    var brouillon = rempli
      ? { genre: S.genre, texte: S.texte, fiche: f, cible: S.cible, cibleNom: S.cibleNom, date: S.date, edition: S.edition }
      : null;
    var json = JSON.stringify(brouillon);
    if (json === brouillonEcrit) return;
    brouillonEcrit = json;
    // Recopié par le JSON : ce qui s'écrit est l'état de cet instant, pas celui d'après.
    Store.ecrireMeta('brouillon', JSON.parse(json)).catch(function () { brouillonEcrit = ''; });
  }

  function brouillonBientot() {
    if (minuteurBrouillon) clearTimeout(minuteurBrouillon);
    minuteurBrouillon = setTimeout(enregistrerBrouillon, 300);
  }

  function remettreBrouillon() {
    return Store.lireMeta('brouillon', null).then(function (b) {
      if (!b || saisieEnCours()) return;
      brouillonEcrit = JSON.stringify(b);
      S.genre = b.genre;
      S.texte = b.texte || '';
      var fiche = Core.ficheVierge();
      Object.keys(b.fiche || {}).forEach(function (k) { fiche[k] = b.fiche[k]; });
      S.fiche = fiche;
      S.date = b.date || S.date;
      S.cible = b.cible;
      S.cibleNom = b.cibleNom || '';
      // Une note partie entre-temps ne se modifie plus : son texte redevient une note neuve.
      S.edition = S.notes.some(function (n) { return n.uuid === b.edition && !n.envoyee; }) ? b.edition : null;
      render();
    });
  }

  // ---- Chargement de l'état ---------------------------------------------------

  function charger() {
    return Promise.all([
      Store.listerNotes(),
      Store.lireReferentiel('projets'),
      Store.lireReferentiel('backlogs'),
      Store.lireDernierLot(),
      Store.lireReferentiel('courses'),
      Store.lireMeta('courses_coches', {}),
      Store.lireMeta('courses_pris', {}),
      Store.lireMeta('courses_dernier_lot', null),
      Store.lireMeta('courses_volet_force', { pour: '', articles: {} }),
      Store.lireMeta('courses_envoyees', {}),
      Store.lireMeta('courses_liste_tel', null),
      Store.lireMeta('courses_remise', null),
      Store.lireMeta('liaison', null),
      Store.lireMeta('echange', {}),
      Store.lireMeta('empreintes', {}),
      Store.lireMeta('boite_envoi', []),
    ]).then(function (r) {
      S.notes = r[0];
      // Relus une seule fois, à l'ouverture : ensuite, c'est l'état en mémoire qui est juste.
      if (!S.pret) {
        S.liaison = r[12];
        S.echange = r[13] || {};
        S.empreintes = r[14] || {};
        S.boite = r[15] || [];
      }
      if (r[3]) S.dernierLot = r[3];
      var projets = r[1] ? Core.parseReferentiel(r[1]) : null;
      if (projets && projets.ok) {
        S.projets = projets.projets;
        S.projetsGenereLe = projets.genere_le;
      }
      var backlogs = r[2] ? Core.parseReferentiel(r[2]) : null;
      if (backlogs && backlogs.ok) {
        S.backlogs = backlogs.projets;
        S.backlogsGenereLe = backlogs.genere_le;
        S.backlogsRdv = backlogs.rdv;
      }
      var courses = r[4] ? Core.parseCourses(r[4]) : null;
      if (courses && courses.ok) S.courses = courses;
      S.cochesCourses = r[5] || {};
      // L'ancienne forme (une carte à plat, sans liste) est abandonnée : c'est précisément
      // elle qui gardait les « pris » d'une course à l'autre.
      S.prisCourses = r[6] && r[6].articles ? r[6] : { pour: '', articles: {} };
      if (r[7]) S.dernierLotCourses = r[7];
      if (r[8] && r[8].articles) S.voletForce = r[8];
      S.cochesEnvoyees = r[9] || {};
      S.listeTel = r[10] && r[10].volets ? r[10] : null;
      S.remiseCourses = r[11] && Array.isArray(r[11].lots) ? r[11] : null;
      // Une coche locale qui vise un article disparu du référentiel est retirée : sans
      // cela, elle repartirait dans chaque lot pour être ignorée à chaque fois.
      if (S.courses) {
        var connus = {};
        S.courses.articles.forEach(function (a) { connus[a.uuid] = 1; });
        var nettoyee = {};
        var perdue = false;
        Object.keys(S.cochesCourses).forEach(function (u) {
          if (connus[u]) nettoyee[u] = S.cochesCourses[u];
          else perdue = true;
        });
        if (perdue) {
          S.cochesCourses = nettoyee;
          Store.ecrireMeta('courses_coches', nettoyee).catch(function () {});
        }
        var envoyeesConnues = {};
        var envoyeePerdue = false;
        Object.keys(S.cochesEnvoyees).forEach(function (u) {
          if (connus[u]) envoyeesConnues[u] = S.cochesEnvoyees[u];
          else envoyeePerdue = true;
        });
        if (envoyeePerdue) {
          S.cochesEnvoyees = envoyeesConnues;
          Store.ecrireMeta('courses_envoyees', envoyeesConnues).catch(function () {});
        }
      }
      // Une cible qui a disparu du référentiel repasse « Sans projet » : le téléphone ne
      // propose jamais une cible qu'il ne connaît plus.
      if (S.cible && !S.projets.some(function (p) { return p.cle === S.cible; })) {
        S.cible = null;
        S.cibleNom = '';
      }
      // Un genre devenu impossible (référentiel rechargé) retombe sur la note libre.
      // Jamais sous une fiche déjà remplie : elle disparaîtrait de l'écran toute seule.
      if (!saisieEnCours()) assainirGenre();
      render();
      // La notification « X à envoyer » suit l'état réel de la file (avenant A8).
      mettreAJourNotificationEnvoi();
    });
  }

  // ---- Délégation d'événements (posée une seule fois) -------------------------

  function surClic(evenement) {
    var el = evenement.target.closest('[data-action]');
    if (!el) return;
    // Un clic DANS la feuille ne ferme pas le calque qui la porte (seul le fond ferme).
    if (el.classList.contains('calque') && evenement.target.closest('.feuille')) return;
    var action = el.dataset.action;

    // Le bandeau de succès s'efface au premier geste qui suit (avenant A3) — il a dit ce
    // qu'il avait à dire.
    if (S.succes && action !== 'aller-projet') {
      S.succes = null;
    }

    if (action === 'onglet') {
      lireSaisie();
      S.ecran = el.dataset.cible;
      render();
      window.scrollTo(0, 0);
    } else if (action === 'aller-projet') {
      // Le bandeau collant ramène au choix du projet (avenant A1).
      lireSaisie();
      S.ecran = 'note';
      render();
      var blocProjet = document.getElementById('bloc-projet');
      if (blocProjet) blocProjet.scrollIntoView({ block: 'center' });
    } else if (action === 'riche') {
      outilRicheAgir(el.dataset.outil);
    } else if (action === 'projet') {
      lireSaisie();
      S.cible = el.dataset.cle || null;
      S.cibleNom = el.dataset.nom || '';
      // Les cibles de la fiche appartiennent au projet : en changer remet colonne et
      // catégorie à choisir (titre, description, liens et options sont conservés).
      S.fiche.colonne_id = null;
      S.fiche.colonne_libelle = '';
      S.fiche.categorie_id = null;
      S.fiche.categorie_libelle = '';
      assainirGenre();
      render();
    } else if (action === 'genre') {
      lireSaisie();
      S.genre = el.dataset.cle;
      render();
    } else if (action === 'ouvrir-calendrier') {
      lireSaisie();
      var base = Core.dateValide(S.date) ? S.date : Core.dateISO();
      S.calendrier = { annee: Number(base.slice(0, 4)), mois: Number(base.slice(5, 7)) - 1, cible: 'note' };
      render();
    } else if (action === 'ouvrir-calendrier-fiche') {
      var baseFiche = Core.dateValide(S.fiche.date_valeur) ? S.fiche.date_valeur : Core.dateISO();
      S.calendrier = {
        annee: Number(baseFiche.slice(0, 4)),
        mois: Number(baseFiche.slice(5, 7)) - 1,
        cible: 'fiche',
      };
      render();
    } else if (action === 'cal-mois') {
      var delta = Number(el.dataset.delta);
      var d = new Date(S.calendrier.annee, S.calendrier.mois + delta, 1);
      S.calendrier = { annee: d.getFullYear(), mois: d.getMonth(), cible: S.calendrier.cible };
      render();
    } else if (action === 'cal-jour') {
      if (S.calendrier && S.calendrier.cible === 'fiche') {
        S.fiche.date_valeur = el.dataset.iso;
      } else {
        S.date = el.dataset.iso;
      }
      S.calendrier = null;
      render();
    } else if (action === 'cal-fermer') {
      S.calendrier = null;
      render();
    } else if (action === 'fiche-colonne') {
      S.fiche.rdv = false;
      S.fiche.colonne_id = Number(el.dataset.id);
      S.fiche.colonne_libelle = el.dataset.libelle || '';
      // L'heure n'a de sens que pour un rendez-vous ; l'échéance éventuelle reste.
      S.fiche.heure = '';
      render();
    } else if (action === 'fiche-rdv') {
      S.fiche.rdv = true;
      S.fiche.colonne_id = null;
      S.fiche.colonne_libelle = '';
      render();
    } else if (action === 'fiche-sans-echeance') {
      S.fiche.date_valeur = '';
      render();
    } else if (action === 'fiche-rappel') {
      S.fiche.rappel_home = el.checked === true;
      render();
    } else if (action === 'fiche-position') {
      S.fiche.position = el.dataset.cle === 'haut' ? 'haut' : 'bas';
      render();
    } else if (action === 'fiche-categorie') {
      S.fiche.categorie_id = Number(el.dataset.id);
      S.fiche.categorie_libelle = el.dataset.libelle || '';
      render();
    } else if (action === 'fiche-maturite') {
      S.fiche.maturite = el.dataset.cle;
      render();
    } else if (action === 'fiche-coeur') {
      S.fiche.coup_de_coeur = el.checked === true;
      render();
    } else if (action === 'fiche-ajouter-lien') {
      S.fiche.liens.push({ libelle: '', url: '' });
      render();
    } else if (action === 'fiche-retirer-lien') {
      S.fiche.liens.splice(Number(el.dataset.index), 1);
      render();
    } else if (action === 'enregistrer') {
      enregistrer();
    } else if (action === 'annuler-edition') {
      S.edition = null;
      remiseAZero();
      render();
    } else if (action === 'editer') {
      var note = S.notes.filter(function (n) { return n.uuid === el.dataset.uuid; })[0];
      if (!note || note.envoyee) {
        signalerErreur('Cette note a été envoyée : elle est figée.');
        return;
      }
      if (S.enVol[note.uuid]) {
        signaler('Cette note est en train de partir vers le PC.');
        return;
      }
      // Ouvrir une note en édition ÉCRASE ce qui est en cours de saisie. C'était le seul
      // geste de l'application qui détruisait du travail sans un mot — et les notes typées
      // l'ont aggravé : on perdait une ligne, on perdrait maintenant un formulaire entier.
      // On demande donc, avec le calque de confirmation déjà employé par « Supprimer ».
      if (saisieEnCours()) {
        S.confirmation = {
          titre: 'Abandonner la saisie en cours ?',
          texte: "Ce que tu es en train d'écrire n'a pas été enregistré et sera perdu si " +
            'tu ouvres cette note.',
          libelle: 'Ouvrir quand même',
          action: function () { ouvrirEnEdition(note); },
        };
        render();
        return;
      }
      ouvrirEnEdition(note);
    } else if (action === 'supprimer') {
      var uuid = el.dataset.uuid;
      S.confirmation = {
        titre: 'Supprimer cette note ?',
        texte: "Elle n'a pas encore été envoyée : elle disparaîtra définitivement du téléphone.",
        libelle: 'Supprimer',
        action: function () {
          if (S.enVol[uuid]) {
            signaler('Trop tard : cette note est en train de partir vers le PC.');
            return;
          }
          Store.supprimerNote(uuid)
            .then(charger)
            .then(function () { signalerSucces('Note supprimée.'); })
            .catch(function (e) { signalerErreur(String(e.message || e)); });
        },
      };
      render();
    } else if (action === 'envoyer') {
      preparerEnvoi('attente');
    } else if (action === 'tout-renvoyer') {
      preparerEnvoi('tout');
    } else if (action === 'retelecharger') {
      // Le fichier s'est perdu dans les Téléchargements, ou le navigateur l'a bloqué :
      // on le refabrique À L'IDENTIQUE. Rien n'est renvoyé, rien n'est marqué.
      if (!S.dernierLot) {
        signaler('Aucun lot à retélécharger.');
      } else if (telecharger(S.dernierLot.nom, S.dernierLot.json)) {
        signalerSucces('Fichier retéléchargé : ' + S.dernierLot.nom);
      } else {
        signalerErreur("Le téléchargement n'a pas démarré.");
      }
    } else if (action === 'depot-fait') {
      S.depot = null;
      render();
    } else if (action === 'bascule-envoyees') {
      S.toutAfficherEnvoyees = !S.toutAfficherEnvoyees;
      render();
    } else if (action === 'selection-ouvrir') {
      S.selection = {};
      S.ecran = 'file';
      render();
      // Les cases sont dans la liste « Envoyées », plus bas : on y emmène Julien, sinon le
      // bouton semble n'avoir rien fait.
      var liste = document.querySelector('.note-choix');
      if (liste) liste.scrollIntoView({ block: 'center' });
    } else if (action === 'selection-fermer') {
      S.selection = null;
      render();
    } else if (action === 'choisir') {
      var u = el.dataset.uuid;
      if (S.selection[u]) delete S.selection[u];
      else S.selection[u] = true;
      render();
    } else if (action === 'selection-tout') {
      var envoyees = S.notes.filter(function (n) { return n.envoyee; });
      var toutesCochees = envoyees.every(function (n) { return S.selection[n.uuid]; });
      S.selection = {};
      if (!toutesCochees) {
        envoyees.forEach(function (n) { S.selection[n.uuid] = true; });
      }
      render();
    } else if (action === 'renvoyer-selection') {
      // Tout est déjà en mémoire : le lot se construit et se télécharge SYNCHRONIQUEMENT,
      // dans le geste. Aucune écriture : ces notes sont déjà envoyées, on ne fait que
      // refabriquer un fichier pour le PC, qui dédoublonne par UUID.
      var choisies = S.notes
        .filter(function (n) { return n.envoyee && S.selection && S.selection[n.uuid]; })
        .sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
      if (choisies.length === 0) {
        signalerErreur('Coche au moins une note.');
        return;
      }
      var quand = new Date();
      var idLot = Core.uuid();
      var nomLot = Core.lotFilename(idLot, quand);
      var jsonLot = Core.lotJson(Core.buildLot(choisies, idLot, Core.horodatage(quand)));
      if (S.liaison) {
        S.dernierLot = { nom: nomLot, json: jsonLot, envoye_le: Core.horodatage(quand), nb: choisies.length };
        Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
        S.selection = null;
        mettreDansLaBoite(nomLot, jsonLot)
          .then(echangerMaintenant)
          .catch(function (e) { signalerErreur(String(e.message || e)); });
        return;
      }
      if (!telecharger(nomLot, jsonLot)) {
        signalerErreur("Le téléchargement n'a pas démarré. Réessaie.");
        return;
      }
      S.dernierLot = { nom: nomLot, json: jsonLot, envoye_le: Core.horodatage(quand), nb: choisies.length };
      Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
      S.selection = null;
      S.depot = { nom: nomLot, nb: choisies.length };
      render();
    } else if (action === 'activer-notif') {
      demanderNotification();
    } else if (action === 'tester-notif') {
      // Repose la notification tout de suite, puis rend : le diagnostic affiché dit
      // ce que le système a répondu.
      mettreAJourNotificationEnvoi();
      setTimeout(render, 400);
      signaler('Notification reposée — regarde la barre du téléphone.');
    } else if (action === 'echanger') {
      echangerMaintenant();
    } else if (action === 'liaison-ouvrir') {
      S.ecran = 'liaison';
      render();
      window.scrollTo(0, 0);
    } else if (action === 'liaison-relier') {
      relier();
    } else if (action === 'liaison-oublier') {
      S.confirmation = {
        titre: 'Oublier la liaison ?',
        texte: 'Les échanges ne seront plus automatiques : il faudra passer par des fichiers, ou ' +
          'recoller un code de liaison.' +
          (S.boite.length > 0 ? ' Un envoi attend encore : il ne partira qu\'une fois le téléphone relié.' : ''),
        libelle: 'Oublier',
        action: oublierLiaison,
      };
      render();
    } else if (action === 'importer-ref') {
      document.getElementById('fichier-ref').click();
    } else if (action === 'confirmer') {
      var suite = S.confirmation ? S.confirmation.action : null;
      S.confirmation = null;
      render();
      if (suite) suite();
    } else if (action === 'annuler-confirmation') {
      S.confirmation = null;
      S.lotPret = null; // un lot préparé mais non confirmé ne doit rien laisser derrière lui
      render();
    } else if (action === 'backlog-projet') {
      S.backlogProjet = el.dataset.cle;
      S.colonneOuverte = 0;
      render();
      window.scrollTo(0, 0);
    } else if (action === 'backlog-retour') {
      S.backlogProjet = null;
      S.colonneOuverte = null;
      render();
    } else if (action === 'backlog-colonne') {
      var index = Number(el.dataset.index);
      S.colonneOuverte = S.colonneOuverte === index ? null : index;
      render();
    } else if (action === 'backlog-ticket') {
      var projet = S.backlogs.filter(function (p) { return p.cle === S.backlogProjet; })[0];
      if (!projet) return;
      var colonne = projet.colonnes[Number(el.dataset.colonne)];
      // La colonne RDV globale ne puise pas dans le projet ouvert mais dans la liste
      // commune : l'index s'y rapporte.
      var source = el.dataset.global ? S.backlogsRdv : colonne.tickets;
      var ticket = source[Number(el.dataset.index)];
      if (!ticket) return;
      S.ticket = Object.assign({}, ticket, { colonne: colonne.libelle });
      render();
    } else if (action === 'fermer-ticket') {
      S.ticket = null;
      render();
    } else if (action === 'idees-projet') {
      S.ideeProjet = el.dataset.cle;
      S.categorieOuverte = 0;
      render();
      window.scrollTo(0, 0);
    } else if (action === 'idees-retour') {
      S.ideeProjet = null;
      S.categorieOuverte = null;
      render();
    } else if (action === 'idees-categorie') {
      var rang = Number(el.dataset.index);
      S.categorieOuverte = S.categorieOuverte === rang ? null : rang;
      render();
    } else if (action === 'idees-carte') {
      var porteur = S.backlogs.filter(function (p) { return p.cle === S.ideeProjet; })[0];
      var categories = porteur ? Core.categoriesDe(porteur) || [] : [];
      var categorie = categories[Number(el.dataset.categorie)];
      var idee = categorie && (categorie.idees || [])[Number(el.dataset.index)];
      if (!idee) return;
      S.idee = Object.assign({}, idee, {
        categorie: categorie.libelle,
        famille: categorie.famille || null,
      });
      render();
    } else if (action === 'fermer-idee') {
      S.idee = null;
      render();

    // ---- Courses (18-08-2026) ----
    } else if (action === 'courses-vue') {
      S.vueCourses = el.dataset.cible;
      render();
      window.scrollTo(0, 0);
    } else if (action === 'courses-source') {
      S.sourceCourses = el.dataset.cible;
      render();
    } else if (action === 'courses-tout-plier') {
      var groupes = Core.grouperCourses(
        Core.filtrerCourses(S.courses.articles, { source: S.sourceCourses }),
        S.courses.themes,
        enseignesCourses(),
      );
      var ouvert = groupes.some(function (g) { return !S.replisCourses['e:' + g.cle]; });
      // ⚠️ Comme sur le PC : ce bouton n'agit QUE sur les enseignes. Les thèmes repliés à
      // l'intérieur le restent — déplier quatorze thèmes de huit enseignes d'un coup
      // rendrait la liste illisible, et sur un téléphone plus encore.
      groupes.forEach(function (g) {
        if (ouvert) S.replisCourses['e:' + g.cle] = true;
        else delete S.replisCourses['e:' + g.cle];
      });
      render();
    } else if (action === 'courses-plier-enseigne') {
      var cleE = 'e:' + el.dataset.cible;
      if (S.replisCourses[cleE]) delete S.replisCourses[cleE];
      else S.replisCourses[cleE] = true;
      render();
    } else if (action === 'courses-plier-theme') {
      var cleT = el.dataset.cible;
      if (S.replisCourses[cleT]) delete S.replisCourses[cleT];
      else S.replisCourses[cleT] = true;
      render();
    } else if (action === 'courses-cocher') {
      var uuidA = el.dataset.cible;
      var articleC = articlesCourses().filter(function (a) { return a.uuid === uuidA; })[0];
      if (!articleC) return;
      // ⚠️ **Cocher n'ouvre PLUS la saisie** (demande du 19-08-2026, PC et téléphone :
      // « je ne veux pas que l'article change sa hauteur quand je clique dessus »). La ligne
      // garde sa taille, et tout ce qui est en dessous reste où le pouce l'avait vu. La
      // précision se demande, par le bouton « Préciser » qui apparaît une fois coché.
      if (S.cochesCourses[uuidA]) {
        // Décocher ici retire la coche LOCALE, et rien d'autre : si le PC l'avait déjà
        // cochée, elle reste cochée là-bas. Décocher est un geste du PC (§8.2).
        delete S.cochesCourses[uuidA];
        S.saisieCourses = null;
      } else if (articleC.coche || cocheEnvoyee(uuidA)) {
        // Déjà cochée par le PC — ou déjà envoyée au PC —, et pas ici depuis : il n'y a
        // rien à cocher ni à décocher. La case est d'ailleurs inerte à l'écran — un appui
        // n'a aucune raison de faire quoi que ce soit, et surtout pas d'ouvrir un formulaire.
        return;
      } else {
        S.cochesCourses[uuidA] = { quantite: '', commentaire: '' };
      }
      enregistrerCoches();
      render();
    } else if (action === 'courses-preciser') {
      S.saisieCourses = S.saisieCourses === el.dataset.cible ? null : el.dataset.cible;
      render();
    } else if (action === 'courses-fermer-saisie') {
      S.saisieCourses = null;
      render();
    } else if (action === 'courses-basculer-volet') {
      var uuidB = el.dataset.cible;
      var ephB = listeAFaire();
      if (!ephB) return;
      // Une liste neuve efface les bascules de l'ancienne : elles portaient sur d'autres
      // lignes, et les rejouer à l'aveugle n'aurait aucun sens.
      if (S.voletForce.pour !== ephB.uuid) S.voletForce = { pour: ephB.uuid, articles: {} };
      if (S.voletForce.articles[uuidB]) delete S.voletForce.articles[uuidB];
      else S.voletForce.articles[uuidB] = true;
      enregistrerVoletForce();
      render();
    } else if (action === 'courses-pris') {
      var uuidP = el.dataset.cible;
      var listeP = listeAFaire();
      if (!listeP) return;
      // Les « pris » appartiennent à UNE liste : une autre repart de zéro.
      if (S.prisCourses.pour !== listeP.uuid) S.prisCourses = { pour: listeP.uuid, articles: {} };
      if (S.prisCourses.articles[uuidP]) delete S.prisCourses.articles[uuidP];
      else S.prisCourses.articles[uuidP] = true;
      enregistrerPris();
      render();
    } else if (action === 'courses-tout-decocher') {
      // TOUT ce qui se voit coché — reçu du PC, envoyé, ou fait ici (08-10-2026).
      var combien = articlesCourses().filter(estCoche).length;
      if (combien === 0) return;
      S.confirmation = {
        titre: 'Tout décocher ?',
        texte:
          combien + (combien === 1 ? ' article coché sera décoché' : ' articles cochés seront décochés') +
          ' ici, avec leurs quantités, commentaires et enseignes. Le PC décochera tout lui aussi ' +
          'à ton prochain « Envoyer au PC », avant d\'ajouter tes nouvelles coches. ' +
          'La liste à faire, elle, ne bouge pas.',
        libelle: 'Tout décocher',
        action: function () {
          S.cochesCourses = {};
          S.cochesEnvoyees = {};
          S.saisieCourses = null;
          // Une remise NEUVE : l'envoi qui la portera n'existe pas encore. Une remise
          // précédente déjà partie est remplacée — la nouvelle repartira avec l'état d'ici.
          S.remiseCourses = { lots: [] };
          enregistrerCoches();
          enregistrerEnvoyees();
          enregistrerRemise();
          signaler(combien + (combien === 1 ? ' article décoché.' : ' articles décochés.'));
          render();
        },
      };
      render();
    } else if (action === 'courses-envoyer') {
      preparerEnvoiCoches();
    } else if (action === 'courses-enseigne') {
      // (traité par l'écouteur `change` : une liste déroulante n'est pas un clic)
      return;
    } else if (action === 'courses-importer') {
      document.getElementById('fichier-courses').click();
    } else if (action === 'courses-retelecharger') {
      if (S.dernierLotCourses) {
        if (telecharger(S.dernierLotCourses.nom, S.dernierLotCourses.json)) {
          S.depot = { genre: 'courses', nom: S.dernierLotCourses.nom, nb: S.dernierLotCourses.nb };
          render();
        } else {
          signalerErreur("Le téléchargement n'a pas démarré.");
        }
      }
    }
  }

  function demarrer() {
    // Un rendu qui lève laisse l'écran PRÉCÉDENT en place, sans un mot : sur un téléphone,
    // sans console, cela se voit comme « je clique et il ne se passe rien ». On rend donc
    // toute erreur non rattrapée VISIBLE — c'est le seul canal de diagnostic ici.
    window.addEventListener('error', function (e) {
      var detail = e && e.message ? e.message : 'erreur inconnue';
      signalerErreur('Anomalie de l\'application : ' + detail);
    });
    window.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      signalerErreur('Anomalie de l\'application : ' + ((r && r.message) || String(r)));
    });
    // LA cause du « il faut appuyer deux fois » (second avenant) : poser le doigt sur un
    // bouton retire le focus du champ de saisie, le clavier virtuel se referme, la page
    // se réagence — et au moment où le doigt se lève, le bouton n'est plus sous lui : le
    // clic part dans le vide. Empêcher le comportement par défaut du `pointerdown` sur
    // les BOUTONS SEULS garde le focus (donc le clavier, donc la mise en page) intact
    // jusqu'à ce que le clic ait eu lieu. Les champs, cases et listes gardent le leur.
    racine().addEventListener('pointerdown', function (e) {
      var bouton = e.target.closest && e.target.closest('button[data-action]');
      if (bouton) e.preventDefault();
    });
    // Le champ riche prend Entrée et le retour arrière : c'est ce qui enchaîne les puces
    // et ce qui referme puis rouvre les marqueurs quand on coupe une ligne au milieu d'un
    // gras. Si le geste ne s'applique pas, on rend la main au moteur — et si Entrée ne
    // remontait pas (certains claviers virtuels), la ligne naîtrait simplement sans puce :
    // rien ne casse.
    racine().addEventListener('keydown', function (e) {
      var champ = champRiche();
      if (!champ || (e.target !== champ && !champ.contains(e.target))) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        gesteRiche(function (c) { return Core.entreeRiche(c.lignes, c.debut, c.fin, !e.shiftKey); });
        return;
      }
      if (e.key === 'Backspace') {
        var courant = etatRiche();
        if (!courant) return;
        var suite = Core.retourArriereRiche(courant.lignes, courant.debut, courant.fin);
        if (!suite) return; // retour arrière ordinaire : celui du moteur
        e.preventDefault();
        rangerTexteRiche(champ, Core.ecrireModeleRiche(suite.lignes));
        peindreRiche(suite.lignes, Core.bornerRiche(suite.lignes, suite.debut), Core.bornerRiche(suite.lignes, suite.fin));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        var touche = String(e.key).toLowerCase();
        if (touche === 'b' || touche === 'i') {
          e.preventDefault();
          outilRicheAgir(touche === 'b' ? 'gras' : 'italique');
        }
      }
    });
    // Toujours en texte brut : un collage riche apporterait des balises qu'on ne saurait
    // pas réécrire, et des couleurs qui ne sont pas celles de l'application.
    racine().addEventListener('paste', function (e) {
      var champ = champRiche();
      if (!champ || (e.target !== champ && !champ.contains(e.target))) return;
      e.preventDefault();
      var colle = (e.clipboardData || global.clipboardData).getData('text/plain') || '';
      if (colle === '') return;
      gesteRiche(function (c) { return Core.insererRiche(c.lignes, c.debut, c.fin, colle); });
    });
    racine().addEventListener('click', function (e) {
      surClic(e);
      // Projet, colonne, date, genre : un appui change aussi ce qui est en cours d'écriture.
      enregistrerBrouillon();
    });
    // Un doigt posé, un défilement, une touche : l'écran est occupé pour un instant.
    ['pointerdown', 'pointerup', 'scroll', 'keydown', 'input'].forEach(function (geste) {
      document.addEventListener(geste, function () { dernierGeste = Date.now(); }, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        echanger();
      } else {
        // L'application passe derrière : le téléphone peut la fermer sans prévenir.
        lireSaisie();
        enregistrerBrouillon();
      }
    });
    window.addEventListener('pagehide', function () {
      lireSaisie();
      enregistrerBrouillon();
    });
    window.addEventListener('online', echanger);
    setInterval(function () {
      if (document.visibilityState === 'visible') echanger();
    }, INTERVALLE);
    // Cases et listes déroulantes des Courses : `change`, et re-rendu — ce sont des
    // filtres, pas une frappe, il n'y a pas de curseur à préserver.
    racine().addEventListener('change', function (e) {
      var champ = e.target;
      var quoi = champ && champ.dataset && champ.dataset.action;
      if (quoi === 'courses-coches-seulement') {
        S.cochesSeulementCourses = champ.checked;
        render();
      } else if (quoi === 'courses-theme') {
        S.themeCourses = champ.value;
        render();
      } else if (quoi === 'courses-enseigne') {
        // ⚠️ L'enseigne de la coche vit dans la coche LOCALE, à côté de la quantité. Elle
        // ne modifie jamais l'article de l'instantané : le PC gardera son enseigne par
        // défaut, exactement comme la demande le veut.
        var uuidE = champ.dataset.cible;
        ouvrirCocheLocale(uuidE);
        S.cochesCourses[uuidE].enseigne_id = champ.value === '' ? null : Number(champ.value);
        enregistrerCoches();
        render();
      }
    });
    racine().addEventListener('input', function (e) {
      var champ = e.target;
      if (!champ) return;
      // Reprendre la saisie efface le bandeau de succès (sans re-rendu : il partira au
      // prochain, le champ garde son focus) — ET DÉSARME LES MINUTEURS. Sans cela, le
      // rendu différé de la confirmation précédente (2,6 s puis 6 s) réécrivait tout
      // #app en plein mot : le clavier se refermait, le curseur sautait. Écrire vaut
      // acquittement (audit du 07-08-2026).
      if (S.minuteurSucces) {
        clearTimeout(S.minuteurSucces);
        S.minuteurSucces = null;
      }
      if (S.minuteurMessage) {
        clearTimeout(S.minuteurMessage);
        S.minuteurMessage = null;
      }
      S.message = null;
      if (S.succes) S.succes = null;
      if (champ.id === 'liaison-code') {
        S.codeSaisi = champ.value;
        return;
      }
      brouillonBientot();
      // Champ riche (fiche ou saisie libre) : le DOM vient d'être modifié par la frappe,
      // on le relit. Aucun repeint ici — ce serait perdre le curseur à chaque touche.
      if (champ.classList && champ.classList.contains('champ-riche-js')) {
        var lu = Core.ecrireModeleRiche(lireRiche(champ, null).lignes);
        rangerTexteRiche(champ, lu);
        champ.classList.toggle('saisie-riche-vide', lu === '');
        return;
      }
      // Champs des Courses (18-08-2026) : même règle — l'état suit la frappe, SANS
      // re-rendu. La recherche est la seule à re-rendre, et seulement quand la frappe
      // s'arrête : sinon la liste des 264 articles se recomposerait à chaque touche.
      var actionChamp = champ.dataset && champ.dataset.action;
      if (actionChamp === 'courses-recherche') {
        S.rechercheCourses = champ.value;
        if (S.minuteurRecherche) clearTimeout(S.minuteurRecherche);
        S.minuteurRecherche = setTimeout(function () {
          S.minuteurRecherche = null;
          render();
          // Le champ est reconstruit par le rendu : on lui rend le focus et le curseur en
          // fin de texte, sans quoi la frappe suivante partirait dans le vide.
          var neuf = racine().querySelector('[data-action="courses-recherche"]');
          if (neuf) {
            neuf.focus();
            neuf.setSelectionRange(neuf.value.length, neuf.value.length);
          }
        }, 250);
        return;
      }
      if (actionChamp === 'courses-quantite' || actionChamp === 'courses-commentaire') {
        var uuidS = champ.dataset.cible;
        ouvrirCocheLocale(uuidS);
        S.cochesCourses[uuidS][actionChamp === 'courses-quantite' ? 'quantite' : 'commentaire'] =
          champ.value;
        enregistrerCoches();
        return;
      }
      // Champs de la fiche Ticket/Idée (data-champ) : l'état suit la frappe, SANS re-rendu
      // — re-rendre à chaque touche ferait perdre le focus, comme pour la saisie libre.
      var nom = champ.dataset && champ.dataset.champ;
      if (!nom) return;
      if (nom === 'lien-libelle' || nom === 'lien-url') {
        var lien = S.fiche.liens[Number(champ.dataset.index)];
        if (lien) lien[nom === 'lien-url' ? 'url' : 'libelle'] = champ.value;
      } else {
        S.fiche[nom] = champ.value;
      }
    });
    document.getElementById('fichier-ref').addEventListener('change', function (e) {
      var fichier = e.target.files && e.target.files[0];
      if (fichier) chargerFichierReferentiel(fichier);
      e.target.value = ''; // recharger deux fois le même fichier doit remarcher
    });
    document.getElementById('fichier-courses').addEventListener('change', function (e) {
      var fichier = e.target.files && e.target.files[0];
      if (fichier) chargerFichierCourses(fichier);
      e.target.value = '';
    });
    render();
    charger()
      .then(remettreBrouillon)
      .then(function () {
        S.pret = true;
        echanger();
      })
      .catch(function (e) {
        signalerErreur('Stockage local indisponible : ' + String(e.message || e));
      });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(lireVersion).catch(function () {});
      // Le cache n'existe pas encore au moment où `register` résout : on relit un peu
      // plus tard, et à chaque prise de contrôle par un nouveau service worker.
      navigator.serviceWorker.addEventListener('controllerchange', lireVersion);
      setTimeout(lireVersion, 1500);
    }
    lireVersion();
  }

  // Version réellement servie, déduite du nom du cache du service worker.
  function lireVersion() {
    if (!global.caches) return Promise.resolve();
    return caches
      .keys()
      .then(function (cles) {
        var trouve = cles.filter(function (k) { return k.indexOf('cockpit-notes-v') === 0; })[0];
        var v = trouve ? trouve.replace('cockpit-notes-', '') : null;
        if (v && v !== S.version) {
          S.version = v;
          render();
        }
      })
      .catch(function () {});
  }

  global.CockpitNotes = { demarrer: demarrer, _etat: S };
  document.addEventListener('DOMContentLoaded', demarrer);
})(window);

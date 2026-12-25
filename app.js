// app.js — INTERFACE de l'application mobile de notes du Cockpit.
//
// Vanilla, sans framework : un objet d'état unique `S`, un `render()` qui réécrit l'écran,
// et une délégation d'événements posée une seule fois (aucun gestionnaire à rebrancher
// après chaque rendu). Toute confirmation passe par une **modale maison**, jamais par un
// dialogue du navigateur ; une confirmation posée par-dessus un autre calque passe devant.
//
// Cinq onglets en bas : **Aujourd'hui**, **Notes** (l'accueil), **Idées**, **Backlog**, **Courses**.
// Par-dessus : une note, une idée ou un ticket ouvert, l'état des échanges, la liaison. Rien de tout cela
// n'a de bouton « Enregistrer ». Seule en garde un la fiche d'un ticket d'avant, qui attend sa place dans
// les notes.
//
// Les idées et les tickets (24-12-2026) passent par les mêmes fonctions que les notes : là où ils
// diffèrent, `S.sorte` ('notes', 'idees' ou 'tickets') dit ce qui est ouvert, et `S.ecran` ce qui est
// en liste.
(function (global) {
  'use strict';

  var Core = global.Core;
  var Store = global.Store;

  var S = {
    // 'jour', 'notes', 'idees', 'tickets', 'courses' ; et par-dessus : 'note', 'echanges', 'liaison'.
    ecran: 'notes',
    // Où l'on a laissé chaque onglet : un appui dessus y ramène.
    laisse: {},
    // Ce qu'on entoure un instant : la carte ou la ligne d'où l'on revient, ou ce qu'on vient de créer.
    marque: null,
    notes: [],
    idees: [],
    // Les catégories d'idées, supprimées comprises. Vide tant que le PC n'a pas envoyé les siennes.
    categories: [],
    // Les tickets et leurs colonnes, sur le même modèle.
    tickets: [],
    colonnes: [],
    // La petite fenêtre du moment, ou `null`. Catégories et colonnes : 'saisie', 'suppression', 'famille',
    // avec leur `sorte`. Ticket ouvert : 'date', 'liens'.
    feuille: null,
    // Recherche et filtres de chaque liste.
    vues: { jour: vueVierge(), notes: vueVierge(), idees: vueVierge(), tickets: vueVierge() },
    // Le projet du Backlog : le dernier regardé sur ce téléphone.
    backlogProjet: null,
    // Le projet choisi à l'ouverture des Idées. Il vient du PC, jamais d'ici.
    projetIdees: null,
    // ---- La note, l'idée ou le ticket ouvert ----
    sorte: 'notes',
    // Son identifiant : une page blanche a déjà le sien, elle n'entre au stockage qu'écrite.
    edition: null,
    // Ce qu'aura une page blanche en naissant : date, projet, épingle.
    naissance: null,
    // 'note' : le texte s'enregistre tout seul. 'ticket' ou 'idee' : la fiche, qui se valide.
    genre: 'note',
    texte: '',
    // Le texte au stockage. Différent de `texte` : il reste à enregistrer.
    garde: '',
    // Ce qu'on rend à la corbeille si tout a été effacé.
    plusLong: '',
    cible: null,
    cibleNom: '',
    // L'identifiant de la catégorie d'une idée (`rangsIdees`).
    categorie: null,
    // Tout ce qu'un ticket ouvert a autour de son texte : colonne, date, prioritaire, rappel, liens.
    reglages: {},
    // Dans quel état il a été ouvert, et sa version à ce moment : le PC garde alors son texte d'avant.
    etatOuvert: 'active',
    ouvertLe: null,
    fiche: Core.ficheVierge(),
    ficheDepart: '',
    // La reconnaissance vocale en cours, ou `null`.
    dictee: null,
    projets: [],
    projetsGenereLe: '',
    backlogs: [],
    backlogsGenereLe: '',
    // Le mini-calendrier de la fiche d'un ticket.
    calendrier: null,
    confirmation: null,
    // Lot fabriqué d'avance, en attente du « Confirmer » (voir `preparerEnvoi`).
    lotPret: null,
    // Panneau d'accompagnement du dépôt : il RESTE à l'écran jusqu'à ce que Julien le
    // ferme. Un message fugace ne suffit pas — le transport est manuel, il faut le guider.
    depot: null,
    // Dernier lot fabriqué, conservé pour pouvoir le retélécharger sans rien renvoyer.
    dernierLot: null,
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
    // Le geste inverse, proposé quelques secondes avec le message.
    annuler: null,
    // Ce que l'application a constaté en posant (ou non) la notification « X à envoyer »
    // (second avenant) : affiché dans Échanges, pour qu'un défaut se LISE sur le téléphone
    // au lieu de se deviner.
    diagnosticNotif: 'pas encore tenté',
    // ---- Courses ----
    // Le fichier du PC, ou `null` tant qu'il n'est pas arrivé.
    courses: null,
    // Les gestes faits ici que le fichier du PC ne montre pas encore (`core.js`, « COURSES »).
    etatsCourses: {},
    // 'articles' (on coche) ou 'liste' (celle qu'on tient en magasin).
    vueCourses: 'articles',
    rechercheCourses: '',
    rapidesCourses: false,
    // Magasins dépliés, par leur clé. `null` : rien choisi, le premier est ouvert.
    magasinsOuverts: null,
    // ⚠️ Ce qu'on n'a pas trouvé au drive et qu'on prendra sur place : une décision du moment, qui reste
    // sur CE téléphone. Le PC n'en saura rien.
    passesCourses: {},
    // L'article dont la précision est ouverte.
    saisieCourses: null,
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
    // Vrai une fois l'état relu et le brouillon remis : rien ne part ni ne s'écrit avant.
    pret: false,
    // Minuteur de la recherche : la liste ne se recompose qu'à l'arrêt de la frappe.
    minuteurRecherche: null,
  };

  function vueVierge() {
    return {
      recherche: '',
      // `undefined` rien de choisi ; une clé, ou 'sans' ce qui n'a pas de projet. Notes : `null`, tous.
      projet: undefined,
      // Une recherche cherche partout : elle a son propre choix, et rend l'autre quand on l'efface.
      projetCherche: null,
      rangees: false,
      // Backlog et Idées : la ligne du sommaire qui est ouverte.
      choix: null,
      // « Aujourd'hui » seul : la sorte de choses trouvées qu'on regarde, ou `null` pour toutes.
      trouve: null,
      // Le projet que les notes montrent vraiment : une page blanche naît là.
      montre: null,
    };
  }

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

  // `annuler` : le geste inverse, offert le temps du message. `surPlace` : sans redessiner l'écran.
  function signaler(texte, ton, annuler, surPlace) {
    effacerMessage();
    S.message = texte;
    S.tonMessage = ton === 'erreur' || ton === 'succes' ? ton : 'neutre';
    S.annuler = annuler || null;
    S.minuteurMessage = setTimeout(effacerMessage, annuler ? 8000 : S.tonMessage === 'erreur' ? 4200 : 2600);
    // En pleine frappe, un rendu complet fermerait le clavier : le message se pose seul.
    if (surPlace || champActif()) racine().insertAdjacentHTML('beforeend', messageHtml());
    else render();
  }

  function effacerMessage() {
    if (S.minuteurMessage) clearTimeout(S.minuteurMessage);
    S.minuteurMessage = null;
    S.message = null;
    S.annuler = null;
    var pose = racine().querySelector('.message');
    if (pose) pose.remove();
  }

  // Le curseur est-il dans un champ de l'application ?
  function champActif() {
    var a = document.activeElement;
    return !!(a && racine().contains(a) &&
      (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)));
  }

  // Les couleurs de validation classiques (avenant A4) : rouge pour ce qui a échoué,
  // vert pour ce qui a abouti — le neutre reste aux informations.
  function signalerErreur(texte) {
    signaler(texte, 'erreur');
  }

  function signalerSucces(texte) {
    signaler(texte, 'succes');
  }

  // ---- Rendu -----------------------------------------------------------------

  // Tout ce qui s'échange avec le PC, et son nom.
  var SORTES = ['notes', 'idees', 'categories', 'tickets', 'colonnes'];
  var NOMS = { notes: 'note', idees: 'idée', categories: 'catégorie', tickets: 'ticket', colonnes: 'colonne' };

  function parSorte(faire) {
    var parties = {};
    SORTES.forEach(function (sorte) { parties[sorte] = faire(sorte); });
    return parties;
  }

  function nbEnTout(parties) {
    return SORTES.reduce(function (n, sorte) { return n + parties[sorte].length; }, 0);
  }

  // « 2 notes », « 1 idée », « 2 notes, 1 idée et 3 tickets ».
  function compter(parties) {
    return SORTES.filter(function (sorte) { return parties[sorte].length > 0; }).map(function (sorte) {
      return pluriel(parties[sorte].length, NOMS[sorte]);
    }).join(', ').replace(/, ([^,]*)$/, ' et $1') || '0 notes';
  }

  function pluriel(n, nom) {
    return n + ' ' + nom + (n === 1 ? '' : 's');
  }

  function enAttente() {
    return parSorte(function (sorte) { return S[sorte].filter(Core.aEnvoyer); });
  }

  function nbEnAttente() {
    return nbEnTout(enAttente());
  }

  function compterEnAttente() {
    return compter(enAttente());
  }

  // Les courses qui n'ont pas encore quitté ce téléphone.
  function nbCoursesEnAttente() {
    var dansLaBoite = S.boite.some(function (f) { return f.courses; });
    return dansLaBoite ? Object.keys(S.etatsCourses).length : Core.nbEtatsAEnvoyer(S.etatsCourses);
  }

  // L'état des échanges en quelques mots, visible de partout.
  function phraseEtat(attente) {
    var courses = nbCoursesEnAttente();
    var notes = [attente > 0 && compterEnAttente(), courses > 0 && pluriel(courses, 'article')].filter(Boolean).join(' et ');
    attente += courses;
    if (!S.liaison) return attente === 0 ? 'Tout est envoyé' : notes + ' à envoyer';
    if (S.echange.echec) {
      return (attente > 0 ? notes + ' en attente · ' : '') +
        (S.echange.refus ? 'liaison à refaire' : 'PC pas joint');
    }
    if (attente > 0) return notes + ' en route';
    return S.boite.length > 0 ? 'Envoi en cours' : 'À jour avec le PC';
  }

  // Dans l'ordre des onglets.
  var TITRES = { jour: 'Aujourd\'hui', notes: 'Notes', idees: 'Idées', tickets: 'Backlog', courses: 'Courses' };

  function classeEtat() {
    return 'etat-echanges' + (nbEnAttente() + nbCoursesEnAttente() > 0 || (S.liaison && S.echange.echec) ? ' etat-echanges-actif' : '');
  }

  function entete() {
    return (
      '<header class="entete">' +
      '<h1 class="marque' + (S.ecran === 'jour' ? ' marque-longue' : '') + '">' + TITRES[S.ecran] + '</h1>' +
      // À 360 px, le plus long des titres et l'état des échanges prennent toute la place.
      (S.version && S.ecran !== 'jour' ? '<span class="version">' + ech(S.version) + '</span>' : '') +
      '<button type="button" class="' + classeEtat() + '" data-action="echanges-ouvrir">' +
      ech(phraseEtat(nbEnAttente())) + '</button>' +
      '</header>'
    );
  }

  var CALENDRIER =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/>' +
    '<path d="M3.5 10h17M8 2.8v4M16 2.8v4"/></svg>';

  // Ce qui est prévu aujourd'hui et pas encore fait, sur l'onglet : l'appli s'ouvre sur les notes.
  function chiffreDuJour() {
    var n = !S.pret ? 0 : Core.pageDuJour(visibles(S.tickets), S.colonnes, S.projets, new Date()).aujourdhui.length;
    return n === 0 ? '' : '<span class="onglet-chiffre" aria-label="' + n + ' aujourd\'hui">' + n + '</span>';
  }

  // Les onglets sont EN BAS, sous le pouce ; « + » et le micro se posent juste au-dessus.
  function onglets() {
    return (
      '<nav class="onglets">' +
      Object.keys(TITRES)
        .map(function (cle) {
          return (
            '<button type="button" class="onglet' + (S.ecran === cle ? ' onglet-actif' : '') + (cle === 'jour' ? ' onglet-jour' : '') +
            '" data-action="onglet" data-cible="' + cle + '">' +
            (cle === 'jour' ? '<span class="onglet-dessin">' + CALENDRIER + '<span id="chiffre-jour">' + chiffreDuJour() + '</span></span>' : '') +
            '<span class="onglet-nom">' + TITRES[cle] + '</span></button>'
          );
        })
        .join('') +
      '</nav>'
    );
  }

  // La barre d'un écran posé par-dessus : le retour, un titre, et ce que l'écran y ajoute.
  function barreHaut(titre, suite) {
    return (
      '<div class="barre-haut">' +
      '<button type="button" class="barre-retour" data-action="retour" aria-label="Retour">←</button>' +
      '<span class="barre-titre">' + titre + '</span>' + (suite || '') + '</div>'
    );
  }

  // -- Écrans 1 et 2 : les notes, les idées --------------------------------------

  // La note, l'idée ou le ticket ouvert.
  function noteDe(uuid) {
    return dansLaListe(S.sorte, uuid);
  }

  // Une idée et un ticket ont un titre et une page ; une note, seulement un texte.
  function titree() {
    return S.sorte !== 'notes';
  }

  function dansLaListe(sorte, uuid) {
    return S[sorte].filter(function (n) { return n.uuid === uuid; })[0] || null;
  }

  // Peut-on créer et modifier des catégories ici ? Pas avant que le PC ait envoyé les siennes avec
  // leur identité : un Cockpit d'avant refuserait tout le fichier qui les porte.
  function gestionCategories() {
    return S.categories.some(function (c) { return typeof c.id === 'number'; });
  }

  // Toutes, supprimées comprises. D'ici là, celles du dernier fichier reçu, en lecture.
  function rangsIdees() {
    if (gestionCategories()) return S.categories;
    return S.backlogs.reduce(function (rangs, p) {
      return rangs.concat((Core.categoriesDe(p) || []).map(function (c, rang) {
        return {
          uuid: 'id:' + c.id, id: c.id, cible: p.cle, libelle: c.libelle, couleur: c.couleur, famille: c.famille || null,
          ordre: rang, etat: 'active',
        };
      }));
    }, []);
  }

  function categoriesDuProjet(cle) {
    return rangsIdees().filter(function (c) { return c.cible === cle && c.etat !== 'supprimee'; });
  }

  function categorieDe(n) {
    return Core.placeurIdees(rangsIdees())(n);
  }

  // Ce qu'une idée retient de sa catégorie.
  function placeCategorie(c) {
    return { categorie: c && gestionCategories() ? c.uuid : null, categorie_id: c && typeof c.id === 'number' ? c.id : null };
  }

  // Un projet archivé au PC emporte ses idées et ses tickets. Ce qui n'est pas encore parti se voit
  // toujours.
  function visibles(liste) {
    return liste.filter(function (n) {
      return S.projets.length === 0 || Core.aEnvoyer(n) || S.projets.some(function (p) { return p.cle === n.cible; });
    });
  }

  function couleurProjet(cle) {
    var projet = S.projets.filter(function (p) { return p.cle === cle; })[0];
    return (projet && projet.couleur) || '#8A8F94';
  }

  function badgeGenre(n) {
    return n.genre === 'ticket' ? '<span class="badge-genre">Ticket</span>'
      : n.genre === 'idee' ? '<span class="badge-genre badge-idee">Idée</span>' : '';
  }

  // `mots` : ce qu'on cherche partout.
  function carteNote(n, mots) {
    var apercu = mots ? Core.apercuTrouve(n.texte, mots) : Core.apercuCarte(n.texte);
    return (
      '<button type="button" class="carte-note' + marqueDe(n.uuid) + '" data-repere="' + ech(n.uuid) +
      '" data-action="note-ouvrir" data-uuid="' + ech(n.uuid) + '" data-sorte="notes"' +
      ' style="--teinte:' + ech(couleurProjet(n.cible)) + '">' +
      '<span class="date-objet">' + ech(Core.dateHeure(n.modifie_le || n.cree_le)) + '</span>' +
      '<span class="carte-titre">' + ech(apercu.titre) + '</span>' +
      (apercu.suite ? '<span class="carte-suite">' + ech(apercu.suite) + '</span>' : '') +
      '<span class="carte-bas">' +
      (n.cible_nom ? '<span class="carte-projet">' + ech(n.cible_nom) + '</span>' : '') + badgeGenre(n) +
      (n.epinglee ? '<span class="carte-epingle">Épinglée</span>' : '') +
      (mots && n.etat === 'archivee' ? '<span class="carte-epingle">Archivée</span>' : '') +
      '</span></button>'
    );
  }

  function marqueDe(cle) {
    return S.marque === cle ? ' carte-tache-neuve' : '';
  }

  // Deux colonnes, remplies en alternance : l'ordre se lit de gauche à droite.
  function grille(notes, mots) {
    return '<div class="grille-notes">' + [0, 1].map(function (colonne) {
      return '<div class="colonne-notes">' + notes
        .filter(function (n, i) { return i % 2 === colonne; })
        .map(function (n) { return carteNote(n, mots); }).join('') + '</div>';
    }).join('') + '</div>';
  }

  // Une rangée de filtres. Le nombre dit, sans y toucher, ce qui n'est pas affiché.
  // Deux formes, comme au PC, pour ne jamais les confondre (24-12-2026) : la vue en onglets
  // soulignés, le projet en pastilles rondes.
  function rangeeFiltres(forme, cle, action, choisi, filtres) {
    return '<div class="filtres filtres-' + forme + '" data-rangee="' + ech(cle) + '">' +
      (forme === 'projet' ? '<span class="filtres-nom">Projet</span>' : '') + filtres.map(function (f) {
      return (
        '<button type="button" class="filtre' + (choisi === f.cle ? ' filtre-actif' : '') +
        '" data-action="' + action + '" data-cle="' + ech(f.cle === null ? '' : f.cle) + '" aria-pressed="' +
        (choisi === f.cle) + '"' + (f.couleur ? ' style="--teinte:' + ech(f.couleur) + '"' : '') + '>' +
        (forme === 'projet' && f.couleur ? '<span class="filtre-point" aria-hidden="true"></span>' : '') +
        ech(f.nom) + ' <span class="filtre-compte">' + f.compte + '</span></button>'
      );
    }).join('') + '</div>';
  }

  var MOTS = {
    jour: { chercher: 'Chercher partout' },
    notes: {
      chercher: 'Chercher dans les notes', aucune: 'Aucune note ici.', rien: 'Rien trouvé dans les notes.',
      actives: 'Notes', rangees: 'Archivées', dicter: 'Dicter une note', nouvelle: 'Nouvelle note',
    },
    idees: { chercher: 'Chercher dans toutes les idées', dicter: 'Dicter une idée', nouvelle: 'Nouvelle idée' },
    tickets: { chercher: 'Chercher dans tous les tickets', dicter: 'Dicter un ticket', nouvelle: 'Nouveau ticket' },
  };

  // Tout ce qui change sous le champ de recherche : il se remplace seul, le clavier reste ouvert.
  function listeNotes() {
    if (S.ecran === 'jour') return listeJour();
    return (S.vues[S.ecran].recherche.trim() === '' ? ''
      : '<div class="vers-partout"><button type="button" data-action="chercher-partout">Chercher partout</button></div>') +
      (S.ecran === 'tickets' ? listeTickets() : S.ecran === 'idees' ? listeIdees() : listeCartes());
  }

  function listeCartes() {
    var vue = S.vues.notes;
    var mots = MOTS.notes;
    var cherche = vue.recherche.trim() !== '';
    var partout = Core.repartirNotes(Core.trierNotes(S.notes), null, vue.recherche);
    var montrees = cherche ? partout.active.concat(partout.archivee) : vue.rangees ? partout.archivee : partout.active;

    var projets = Core.projetsDe(montrees);
    var voulu = cherche ? vue.projetCherche : vue.projet;
    // Un projet qui n'a rien ici laisserait une page vide sans rien qui l'explique.
    var projet = projets.some(function (p) { return p.cle === voulu; }) ? voulu : null;
    vue.montre = projet;
    function garder(n) { return projet === null || (n.cible || 'sans') === projet; }

    var actives = partout.active.filter(garder);
    var rangees = partout.archivee.filter(garder);
    var principales = vue.rangees && !cherche ? rangees : actives;
    return (
      (cherche ? '' : rangeeFiltres('vue', 'vue', 'notes-archives', vue.rangees ? 'archivee' : 'active', [
        { cle: 'active', nom: mots.actives, compte: actives.length },
        { cle: 'archivee', nom: mots.rangees, compte: rangees.length },
      ])) +
      (projets.length > 1
        ? rangeeFiltres('projet', S.ecran, 'notes-filtre', projet, [{ cle: null, nom: 'Tous', compte: montrees.length }]
          .concat(projets.map(function (p) {
            return { cle: p.cle, nom: p.nom, couleur: p.cle === 'sans' ? null : couleurProjet(p.cle), compte: p.compte };
          })))
        : '') +
      (principales.length > 0
        ? grille(principales)
        : '<p class="notes-vide">' + (cherche ? mots.rien : mots.aucune) + '</p>') +
      (cherche && rangees.length > 0
        ? '<h2 class="titre-bloc titre-archives">' + mots.rangees + '</h2>' + grille(rangees)
        : '')
    );
  }

  function ecranNotes() {
    var mots = MOTS[S.ecran];
    return (
      '<input type="search" class="champ champ-recherche" id="notes-recherche" placeholder="' + mots.chercher + '" ' +
      'autocomplete="off" value="' + ech(S.vues[S.ecran].recherche) + '">' +
      '<div id="liste-notes">' + listeNotes() + '</div>' +
      (S.pret && S.ecran !== 'jour' && (S.ecran !== 'tickets' || gestionTickets())
        ? '<div class="boutons-flottants">' +
          '<button type="button" class="flottant flottant-micro" data-action="note-dicter" aria-label="' + mots.dicter + '">' +
          MICRO + '</button>' +
          '<button type="button" class="flottant" data-action="note-nouvelle" aria-label="' + mots.nouvelle + '">+</button>' +
          '</div>'
        : '')
    );
  }

  var MICRO =
    '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" ' +
    'stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/>' +
    '<path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';

  // -- « Aujourd'hui » (25-12-2026) : ce qui est daté, les rappels, et la recherche partout -----------

  function listeJour() {
    // Ouvert par un raccourci, l'écran attend ses tickets sans rien annoncer de faux.
    if (!S.pret) return '';
    if (S.vues.jour.recherche.trim() !== '') return listeTrouvee();
    if (!gestionTickets()) return attenteTickets();
    var page = Core.pageDuJour(visibles(S.tickets), S.colonnes, S.projets, new Date());
    var ou = { projet: null, index: Core.indexColonnes(S.colonnes), maintenant: new Date(), ditColonne: true, jour: true };
    function groupe(titre, classe, tickets) {
      return tickets.length === 0 ? '' : '<section class="groupe-jour"><h2 class="titre-jour' + classe + '">' + titre +
        ' <span class="filtre-compte">' + tickets.length + '</span></h2>' +
        tickets.map(function (t) { return carteTicket(t, ou); }).join('') + '</section>';
    }
    var nbRappels = page.rappels.reduce(function (n, g) { return n + g.tickets.length; }, 0);
    return (
      (groupe('Aujourd\'hui', '', page.aujourdhui) ||
        '<section class="groupe-jour"><h2 class="titre-jour">Aujourd\'hui</h2><p class="jour-vide">Rien de prévu.</p></section>') +
      groupe('En retard', ' en-retard', page.retard) + groupe('À venir', '', page.venir) +
      (nbRappels === 0 ? '' : '<section class="groupe-jour"><h2 class="titre-jour">Rappels <span class="filtre-compte">' + nbRappels +
        '</span></h2>' + groupesCartes(page.rappels, Object.assign({}, ou, { ditProjet: false, carte: carteTicket })) + '</section>')
    );
  }

  var TROUVES = { tickets: 'Tickets', idees: 'Idées', notes: 'Notes' };
  // « Tout » montre le début de chaque sorte : la suivante reste à portée de pouce.
  var DEBUT_TROUVES = 6;

  function listeTrouvee() {
    var vue = S.vues.jour;
    var trouve = Core.chercherPartout({
      tickets: visibles(S.tickets), idees: visibles(S.idees), notes: S.notes, colonnes: S.colonnes, categories: rangsIdees(),
    }, vue.recherche);
    var sortes = Object.keys(TROUVES).filter(function (sorte) { return trouve[sorte].length > 0; });
    if (sortes.length === 0) return '<p class="notes-vide">Rien trouvé, ni ticket, ni idée, ni note.</p>';
    // Une seule sorte trouvée se montre en entier. La sorte choisie n'a plus rien : on revient à tout plutôt
    // que de montrer une page vide.
    var seule = sortes.length === 1;
    var choisie = seule ? sortes[0] : sortes.indexOf(vue.trouve) !== -1 ? vue.trouve : null;
    var ou = {
      projet: null, index: Core.indexColonnes(S.colonnes), place: Core.placeurIdees(rangsIdees()), maintenant: new Date(),
      ditColonne: true, trouve: vue.recherche,
    };
    function nombre(n, sorte) { return n + trouve[sorte].length; }
    return (
      (seule ? '' : rangeeFiltres('vue', 'trouve', 'jour-sorte', choisie, [{ cle: null, nom: 'Tout', compte: sortes.reduce(nombre, 0) }]
        .concat(sortes.map(function (sorte) { return { cle: sorte, nom: TROUVES[sorte], compte: trouve[sorte].length }; })))) +
      sortes.filter(function (sorte) { return choisie === null || choisie === sorte; }).map(function (sorte) {
        var montres = choisie === null ? trouve[sorte].slice(0, DEBUT_TROUVES) : trouve[sorte];
        var reste = trouve[sorte].length - montres.length;
        return '<section class="groupe-jour groupe-cherche">' +
          (choisie === null || seule ? '<h2 class="titre-jour">' + TROUVES[sorte] +
            (seule ? ' <span class="filtre-compte">' + montres.length + '</span>' : '') + '</h2>' : '') +
          (sorte === 'notes' ? grille(montres, vue.recherche)
            : montres.map(function (n) { return (sorte === 'idees' ? carteIdee : carteTicket)(n, ou); }).join('')) +
          (reste === 0 ? '' : '<button type="button" class="bouton bouton-doux" data-action="jour-sorte" data-cle="' + sorte + '">' +
            'Voir ' + (reste === 1 ? 'le dernier' : 'les ' + reste + ' autres') + '</button>') + '</section>';
      }).join('')
    );
  }

  // -- Une note ouverte, ou une idée -------------------------------------------------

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
      : ' Sur le PC : Réglages → « Pousser maintenant », puis charge backlogs.json ici (Échanges).';
  }

  // Pourquoi un ticket n'a pas encore de colonne à proposer — `null` s'il en a (§4.6).
  function motifTicket() {
    if (!S.cible) return 'Choisis d\'abord un projet.';
    if (Core.colonnesCiblables(projetBacklog(S.cible)).length === 0) {
      return projetHorsInstantane()
        ? 'Ce projet ne figure pas encore dans ton instantané des backlogs : ses colonnes ' +
          'sont inconnues ici.' + remedePousser()
        : 'Tickets indisponibles : cet instantané des backlogs date d\'avant les notes ' +
          'typées.' + remedePousser();
    }
    return null;
  }

  // Pourquoi une idée n'a pas encore de catégorie à proposer — `null` si elle en a (§4.6).
  function motifIdee() {
    if (!S.cible) return 'Choisis d\'abord un projet.';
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

  // Le projet d'une note ou d'une fiche. Un projet que le téléphone ne connaît plus reste
  // proposé : l'ouvrir ne doit pas le lui faire perdre.
  function choixProjet() {
    var projets = S.projets.slice();
    if (S.cible && !projets.some(function (p) { return p.cle === S.cible; })) {
      projets.unshift({ cle: S.cible, nom: S.cibleNom });
    }
    return (
      '<label class="choix-projet" style="--teinte:' + ech(couleurProjet(S.cible)) + '">' +
      '<span class="choix-projet-point" aria-hidden="true"></span>' +
      '<select data-action="note-projet" aria-label="Projet">' +
      // Une idée ou un ticket appartient toujours à un projet.
      (titree() && S.cible ? [] : [{ cle: '', nom: 'Sans projet' }]).concat(projets).map(function (p) {
        return '<option value="' + ech(p.cle) + '"' + (p.cle === (S.cible || '') ? ' selected' : '') + '>' +
          ech(p.nom) + '</option>';
      }).join('') +
      '</select></label>'
    );
  }

  // Les choix d'un menu, une famille par groupe, dans l'ordre du sommaire.
  function optionsRangees(rangs, cible, choisie) {
    var rangees = Core.rangeesColonnes(rangs, cible);
    function option(c) {
      return '<option value="' + ech(c.uuid) + '"' + (choisie && c.uuid === choisie.uuid ? ' selected' : '') + '>' +
        ech(Core.nomSitue(c, rangs)) + '</option>';
    }
    return rangees.familles.map(function (f) {
      var options = f.colonnes.map(option).join('');
      return rangees.familles.length === 1 && f.nom === null ? options
        : '<optgroup label="' + ech(f.nom || 'Sans famille') + '">' + options + '</optgroup>';
    }).join('') + (rangees.fait ? option(rangees.fait) : '');
  }

  function choixCategorie() {
    var categories = categoriesDuProjet(S.cible);
    var gestion = S.cible && gestionCategories();
    if (categories.length === 0 && !gestion) return '';
    var choisie = categories.filter(function (c) { return c.uuid === S.categorie; })[0] ||
      Core.categorieAccueil(categories);
    return (
      '<label class="choix-categorie" style="--teinte:' + ech(choisie ? Core.teinteColonne(choisie) : '#8A8F94') + '">' +
      '<select data-action="idee-categorie" aria-label="Catégorie">' +
      (choisie ? '' : '<option value="">Vrac</option>') + optionsRangees(categories, S.cible, choisie) +
      (gestion ? '<option value="nouvelle">+ Nouvelle catégorie…</option>' : '') +
      '</select></label>'
    );
  }

  // La création, et la dernière correction s'il y en a une. Vide tant que la page est blanche.
  function datesNote(n) {
    if (!n) return '';
    var creee = Core.dateHeure(n.cree_le);
    var corrigee = Core.dateHeure(n.modifie_le);
    var e = S.sorte === 'tickets' ? '' : 'e';
    return (creee ? '<span>Créé' + e + ' le ' + ech(creee) + '</span>' : '') +
      (corrigee && corrigee !== creee ? '<span>Corrigé' + e + ' le ' + ech(corrigee) + '</span>' : '');
  }

  function lieuDates(n) {
    return '<p class="dates-note" id="dates-note">' + datesNote(n) + '</p>';
  }

  // Les liens se lisent ici. Ceux d'une idée se modifient au PC, ceux d'un ticket par « Liens ».
  function liensIdee(n) {
    var liens = (n && n.liens) || [];
    if (liens.length === 0) return '';
    return '<div class="liens-idee">' + liens.map(function (l) {
      var nom = ech(l.libelle || l.url);
      return /^https?:/i.test(l.url)
        ? '<a href="' + ech(l.url) + '" target="_blank" rel="noopener noreferrer">' + nom + '</a>'
        : '<span>' + nom + (l.libelle ? ' : ' + ech(l.url) : '') + '</span>';
    }).join('') + '</div>';
  }

  function ecranIdee(n) {
    var epinglee = n ? n.epinglee : S.naissance.epinglee;
    var active = !n || n.etat === 'active';
    var morceaux = Core.separerIdee(S.texte);
    return (
      barreHaut('<span id="etat-note"></span>', active
        ? '<button type="button" class="barre-bouton" data-action="note-epingler" aria-pressed="' + !!epinglee + '">' +
          (epinglee ? 'Épinglée' : 'Épingler') + '</button>'
        : '<span class="barre-mention">De côté</span>') +
      '<main class="page-note">' + lieuDates(n) +
      choixProjet() + choixCategorie() +
      '<textarea class="titre-idee" id="idee-titre" rows="1" placeholder="Titre" aria-label="Titre">' +
      ech(morceaux.titre) + '</textarea>' +
      champRicheHtml('page', 'saisie', morceaux.page, 'Écris ici…', 'saisie-note') +
      liensIdee(n) +
      '</main>' +
      '<div class="actions-note">' +
      '<button type="button" data-action="note-dicter">Dicter</button>' +
      (active
        ? '<button type="button" data-action="note-etat" data-etat="archivee">Mettre de côté</button>'
        : '<button type="button" data-action="note-etat" data-etat="active">Remettre</button>') +
      '<button type="button" class="action-danger" data-action="note-etat" data-etat="corbeille">Supprimer</button>' +
      '</div>' +
      temoinDictee()
    );
  }

  function ecranNote() {
    var n = noteDe(S.edition);
    if (S.sorte === 'idees') return ecranIdee(n);
    if (S.sorte === 'tickets') return ecranTicket(n);
    if (S.genre !== 'note') return ecranFiche(n);
    var epinglee = n ? n.epinglee : S.naissance.epinglee;
    var active = !n || n.etat === 'active';
    var typee = Core.noteTypee(n);
    return (
      barreHaut('<span id="etat-note"></span>', active && !typee
        ? '<button type="button" class="barre-bouton" data-action="note-epingler" aria-pressed="' + !!epinglee + '">' +
          (epinglee ? 'Épinglée' : 'Épingler') + '</button>'
        : active ? '' : '<span class="barre-mention">Archivée</span>') +
      '<main class="page-note">' + lieuDates(n) +
      choixProjet() + (n ? badgeGenre(n) : '') +
      (typee
        ? '<div class="tr-rendu note-lue">' + Core.htmlTexteRiche(S.texte) + '</div>'
        : champRicheHtml('texte', 'saisie', S.texte, 'Écris ta note…', 'saisie-note')) +
      '</main>' +
      '<div class="actions-note">' +
      (typee ? '' :
        '<button type="button" data-action="note-dicter">Dicter</button>' +
        // Tant que le PC n'a pas envoyé ses colonnes, un ticket passe par une fiche, comme avant.
        (gestionTickets()
          ? '<button type="button" data-action="note-en" data-sorte="tickets">Ticket</button>'
          : '<button type="button" data-action="note-fiche" data-genre="ticket">Ticket</button>') +
        '<button type="button" data-action="note-en" data-sorte="idees">Idée</button>') +
      (active
        ? '<button type="button" data-action="note-etat" data-etat="archivee">Archiver</button>'
        : '<button type="button" data-action="note-etat" data-etat="active">Remettre</button>') +
      '<button type="button" class="action-danger" data-action="note-etat" data-etat="corbeille">Supprimer</button>' +
      '</div>' +
      temoinDictee()
    );
  }

  function temoinDictee() {
    return S.dictee
      ? '<button type="button" class="temoin-dictee" data-action="note-dicter">' +
        '<span class="temoin-point" aria-hidden="true"></span>J\'écoute… appuie pour arrêter</button>'
      : '';
  }

  // La fiche d'un ticket ou d'une idée. Elle ne s'enregistre qu'à la demande : à moitié
  // remplie, le PC ne saurait pas où la ranger.
  function ecranFiche(n) {
    var ticket = S.genre === 'ticket';
    return (
      barreHaut(ticket ? 'Ticket' : 'Idée') +
      '<main class="contenu">' + lieuDates(n) +
      '<section class="bloc"><h2 class="titre-bloc">Projet</h2>' + choixProjet() + '</section>' +
      (ticket ? formulaireTicket() : formulaireIdee()) +
      (Core.noteTypee(n)
        ? '<section class="bloc bloc-action">' +
          '<button type="button" class="bouton bouton-doux" data-action="fiche-en-note">En refaire une simple note</button>' +
          '<button type="button" class="bouton bouton-doux" data-action="note-etat" data-etat="archivee">Archiver</button>' +
          '<button type="button" class="bouton bouton-danger" data-action="note-etat" data-etat="corbeille">Supprimer</button>' +
          '</section>'
        : '') +
      '<div class="barre-action">' +
      '<button type="button" class="bouton bouton-fort" data-action="fiche-enregistrer">Enregistrer ' +
      (ticket ? 'le ticket' : 'l\'idée') + '</button></div>' +
      '</main>'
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
  // d'une idée), « texte » (une note) ou « page » (une idée, sous son titre). C'est le seul
  // écart entre les champs — le moteur, les outils et les gestes sont rigoureusement les mêmes.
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
  function champsTitreDescription() {
    return (
      '<section class="bloc">' +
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
      '<h2 class="titre-bloc">Liens web</h2>' + rangeesLiens(S.fiche.liens) +
      '</section>'
    );
  }

  function rangeesLiens(liens) {
    return (
      liens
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
      '<button type="button" class="bouton bouton-doux" data-action="fiche-ajouter-lien">+ Ajouter un lien</button>'
    );
  }

  // Les liens en cours de saisie : ceux d'un ticket ouvert, ou d'une fiche.
  function liensSaisis() {
    return (S.feuille && S.feuille.liens) || S.fiche.liens;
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
  function formulaireTicket() {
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
    // Colonnes inconnues ici : une colonne déjà choisie reste portée telle quelle.
    var motif = motifTicket();
    var sansColonnes = motif && !S.fiche.rdv ? '<p class="explication">' + ech(motif) + '</p>' : '';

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
      champsTitreDescription() +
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
  function formulaireIdee() {
    var categories = Core.categoriesDe(projetBacklog(S.cible)) || [];
    var pastillesCategories = categories
      .map(function (c) {
        var active = S.fiche.categorie_id === c.id;
        return (
          '<button type="button" class="pastille' + (active ? ' pastille-active' : '') +
          '" data-action="fiche-categorie" data-id="' + c.id + '" data-libelle="' + ech(c.libelle) +
          '" style="--teinte:' + ech(c.couleur || '#8A8F94') + '">' + ech(Core.nomSitue(c, categories)) + '</button>'
        );
      })
      .join('');
    var motif = motifIdee();
    var sansCategories = motif ? '<p class="explication">' + ech(motif) + '</p>' : '';
    var maturites = [
      { cle: 'brut', libelle: 'Brut' },
      { cle: 'creuser', libelle: 'À creuser' },
      { cle: 'mure', libelle: 'Mûre' },
    ];

    return (
      champsTitreDescription() +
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

  // -- Écran « Échanges » : la liaison, et tout ce qui sert quand elle tombe ----
  function ecranEchanges() {
    var attente = nbEnAttente();
    return (
      barreHaut('Échanges avec le PC') + '<main class="contenu">' +
      blocLiaison() +
      '<section class="bloc bloc-envoi">' +
      '<h2 class="titre-bloc">' + (S.liaison ? 'Secours : par fichier' : 'Envoi vers le PC') + '</h2>' +
      '<p class="explication">Le fichier se télécharge sur le téléphone : dépose-le ensuite dans le ' +
      'dossier Google Drive du Cockpit.</p>' +
      '<button type="button" class="bouton bouton-fort" data-action="envoyer"' +
      (attente === 0 ? ' disabled' : '') + '>' +
      (attente === 0 ? 'Rien à envoyer' : 'Envoyer ' + compterEnAttente() +
        (S.liaison ? ' par fichier' : '')) +
      '</button>' +
      '<button type="button" class="bouton bouton-doux" data-action="tout-renvoyer"' +
      (S.notes.length + S.idees.length + S.tickets.length === 0 ? ' disabled' : '') + '>Tout renvoyer (réparation)</button>' +
      (S.dernierLot
        ? '<p class="indicateur dernier-lot">Dernier fichier : <span class="depot-fichier">' +
          ech(S.dernierLot.nom) + '</span></p>' +
          '<button type="button" class="bouton bouton-doux" data-action="retelecharger">' +
          'Retélécharger ce fichier</button>'
        : '') +
      '</section>' +
      '<section class="bloc">' +
      '<h2 class="titre-bloc">Fichiers reçus du PC</h2>' +
      '<p class="indicateur">Projets : ' +
      (S.projetsGenereLe ? 'à jour du ' + Core.horodatageFr(S.projetsGenereLe) : '<strong>jamais reçus</strong>') + '</p>' +
      '<p class="indicateur">Backlog et idées : ' +
      (S.backlogsGenereLe ? 'à jour du ' + Core.horodatageFr(S.backlogsGenereLe) : '<strong>jamais reçus</strong>') + '</p>' +
      '<button type="button" class="bouton ' +
      (S.projets.length === 0 ? 'bouton-fort' : 'bouton-doux') +
      '" data-action="importer-ref">Charger un fichier du PC</button>' +
      '<p class="explication">Le fichier est reconnu tout seul : <code>projets.json</code>, ' +
      '<code>backlogs.json</code> ou <code>notes.json</code>.</p>' +
      '</section>' +
      blocNotifications(attente) +
      '</main>'
    );
  }

  // L'état de la liaison. Sans liaison : la proposition de la faire.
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
    var haut = barreHaut('Liaison avec le PC') + '<main class="contenu"><section class="bloc">';
    if (S.liaison) {
      return (
        haut +
        '<p class="explication">Ce téléphone est relié. Le code n\'est plus jamais affiché.</p>' +
        '<button type="button" class="bouton bouton-danger" data-action="liaison-oublier">Oublier la liaison</button>' +
        '</section></main>'
      );
    }
    return (
      haut +
      '<p class="explication">Colle ici le code de liaison, en entier.</p>' +
      '<input class="champ" type="text" id="liaison-code" autocomplete="off" autocapitalize="off" ' +
      'spellcheck="false" placeholder="' + Core.PREFIXE_LIAISON + '…" value="' + ech(S.codeSaisi) + '">' +
      '<button type="button" class="bouton bouton-fort" data-action="liaison-relier"' +
      (S.echangeManuel ? ' disabled' : '') + '>' + (S.echangeManuel ? 'Essai en cours…' : 'Relier') + '</button>' +
      '</section></main>'
    );
  }

  // Le bloc « Notifications » (second avenant). Il ne se contente pas de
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
            ? 'Un rappel « ' + compterEnAttente() +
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

  // -- Le Backlog et les Idées : le sommaire d'un projet, puis la liste qu'on y ouvre ----
  //
  // Mêmes règles et mêmes mots que les pages « Backlog » et « Idées » du PC. Le sommaire, la recherche et la
  // liste se remplacent sous le champ de recherche ; « précédent » ramène d'une liste au sommaire.

  // Peut-on créer et modifier des tickets ici ? Même raison que pour les catégories.
  function gestionTickets() {
    return S.colonnes.some(function (c) { return typeof c.id === 'number'; });
  }

  // Ce qui n'a pas de projet connu ici : une idée écrite avant le premier échange, ou dont le projet est parti.
  var SANS_PROJET = { cle: 'sans', nom: 'Sans projet' };

  function ideesMontrees() {
    return visibles(S.idees).map(function (n) {
      return projetConnu(n.cible) ? n : Object.assign({}, n, { cible: SANS_PROJET.cle });
    });
  }

  function projetsIdees(idees) {
    return S.projets.concat(idees.some(function (n) {
      return n.cible === SANS_PROJET.cle && (n.etat === 'active' || n.etat === 'archivee');
    }) ? SANS_PROJET : []);
  }

  // Au Backlog, le dernier projet regardé sur ce téléphone ; aux Idées, celui que le PC choisit, puis celui
  // qu'on a pris ici.
  function projetMontre(sorte) {
    if (sorte === 'tickets') return projetConnu(S.backlogProjet) || S.projets[0] || null;
    var projets = projetsIdees(ideesMontrees());
    return projets.filter(function (p) { return p.cle === S.vues.idees.projet; })[0] || projetDesIdees() || projets[0] || null;
  }

  // Une ligne du sommaire est-elle ouverte ?
  function listeOuverte() {
    return S.ecran in PLACES && S.vues[S.ecran].choix !== null;
  }

  // Les deux onglets qui ont un sommaire, et ce qui y range.
  var PLACES = { tickets: 'colonnes', idees: 'categories' };

  function lignesDe(sorte, cible) {
    return sorte === 'tickets' ? Core.sommaireBacklog(visibles(S.tickets), S.colonnes, cible)
      : Core.sommaireIdees(ideesMontrees(), rangsIdees(), cible);
  }

  function contient(sorte, cible, choix, uuid) {
    return (sorte === 'tickets' ? Core.groupesBacklog(visibles(S.tickets), S.colonnes, cible, choix)
      : Core.groupesIdees(ideesMontrees(), rangsIdees(), cible, choix)).some(function (g) {
      return g.tickets.some(function (n) { return n.uuid === uuid; });
    });
  }

  // La ligne d'une famille : celle qui n'a qu'une catégorie de son nom n'a pas la sienne.
  function ligneDeFamille(sorte, cible, nom) {
    if (lignesDe(sorte, cible).some(function (l) { return l.cle === 'f:' + nom; })) return 'f:' + nom;
    var c = rangsDuProjet(PLACES[sorte], cible).filter(function (x) { return x.famille === nom; })[0];
    return c ? 'c:' + c.uuid : null;
  }

  var VIDES = {
    prioritaires: 'Aucun ticket prioritaire.',
    dates: 'Aucun rendez-vous, aucune échéance.',
    partages: 'Rien de partagé avec ce projet.',
    fait: 'Rien de terminé pour l\'instant.',
    corbeille: 'La corbeille est vide.',
    epinglees: 'Aucune idée épinglée.',
    decote: 'Aucune idée de côté.',
  };
  // Les lignes qui quittent le sommaire quand elles se vident.
  var ABSENTES = {
    corbeille: 'Corbeille', partages: 'Partagés avec ce projet', epinglees: 'Épinglées', decote: 'De côté',
  };

  function listeTickets() {
    if (!gestionTickets()) return attenteTickets();
    var projet = projetMontre('tickets');
    if (!projet) return '<p class="notes-vide">Aucun projet reçu du PC.</p>';
    var vue = S.vues.tickets;
    var tickets = visibles(S.tickets);
    var ou = { projet: projet.cle, index: Core.indexColonnes(S.colonnes), maintenant: new Date(), carte: carteTicket };
    if (vue.recherche.trim() !== '') {
      ou.partout = ou.ditColonne = true;
      return groupesCartes(Core.chercherTickets(tickets, S.colonnes, S.projets, vue.recherche), ou) ||
        '<p class="notes-vide">Aucun ticket ne correspond.</p>';
    }
    var lignes = Core.sommaireBacklog(tickets, S.colonnes, projet.cle);
    if (vue.choix !== null) return listeDuChoix(vue.choix, lignes, Core.groupesBacklog(tickets, S.colonnes, projet.cle, vue.choix), projet, ou);
    return sommaire('colonnes', S.projets, projet, Core.aFaireParProjet(tickets, S.colonnes), lignes, true);
  }

  function listeIdees() {
    if (!S.pret) return '';
    var vue = S.vues.idees;
    var idees = ideesMontrees();
    var projets = projetsIdees(idees);
    var rangs = rangsIdees();
    var ou = { place: Core.placeurIdees(rangs), carte: carteIdee };
    if (vue.recherche.trim() !== '') {
      ou.partout = ou.ditColonne = true;
      return groupesCartes(Core.chercherIdees(idees, rangs, projets, vue.recherche), ou) ||
        '<p class="notes-vide">Aucune idée ne correspond.</p>';
    }
    var projet = projetMontre('idees');
    if (!projet) return '<p class="notes-vide">Aucune idée ici.</p>';
    ou.projet = projet.cle;
    var lignes = Core.sommaireIdees(idees, rangs, projet.cle);
    if (vue.choix !== null) return listeDuChoix(vue.choix, lignes, Core.groupesIdees(idees, rangs, projet.cle, vue.choix), projet, ou);
    var comptes = {};
    idees.forEach(function (n) { if (n.etat === 'active') comptes[n.cible] = (comptes[n.cible] || 0) + 1; });
    return sommaire('categories', projets, projet, comptes, lignes, gestionCategories() && projet !== SANS_PROJET);
  }

  // `gestes` : peut-on ranger ici ? Chaque famille et chaque catégorie a alors son « ⋯ ».
  function sommaire(sorte, projets, projet, comptes, lignes, gestes) {
    var r = RANGS[sorte];
    function plus(l) {
      if (!gestes || !/^[cf]:/.test(l.cle)) return '';
      var c = l.cle.charAt(0) === 'c' && categorieNommee(sorte, l.cle.slice(2));
      return '<button type="button" class="ligne-plus" data-action="ligne-modifier" data-cle="' + ech(l.cle) + '" aria-label="Modifier ' +
        (c ? 'la ' + r.nom + ' « ' + ech(Core.nomSitue(c, S[sorte])) : 'la famille « ' + ech(l.libelle)) + ' »">⋯</button>';
    }
    return (
      rangeeFiltres('projet', r.contenu, 'backlog-projet', projet.cle, projets.map(function (p) {
        return { cle: p.cle, nom: p.nom, couleur: couleurProjet(p.cle), compte: comptes[p.cle] || 0 };
      })) +
      '<nav class="sommaire' + (gestes ? ' sommaire-range' : '') + '" aria-label="Sommaire">' + lignes.map(function (l) {
        return '<div class="sommaire-rang rang-' + l.forme + marqueDe(l.cle) + '" data-repere="' + ech(l.cle) + '">' +
          '<button type="button" class="sommaire-ligne sommaire-' + l.forme +
          (l.cle === 'prioritaires' && l.compte > 0 ? ' sommaire-rouge' : '') + '" data-action="backlog-choix" data-cle="' +
          ech(l.cle) + '"' + (l.couleur ? ' style="--teinte:' + ech(l.couleur) + '"' : '') + '>' +
          '<span class="sommaire-nom">' + ech(l.libelle) + '</span><span class="filtre-compte">' + l.compte + '</span></button>' + plus(l) + '</div>';
      }).join('') + '</nav>' +
      (gestes ? '<div class="sommaire-gestes">' +
        '<button type="button" data-action="categorie-nouvelle">+ ' + majuscule(r.nom) + '</button>' +
        '<button type="button" data-action="famille-nouvelle">+ Famille</button></div>' : '')
    );
  }

  // Ce que montre la ligne ouverte. Elle a pu disparaître au PC entre-temps : l'écran le dit.
  function listeDuChoix(choix, lignes, groupes, projet, ou) {
    var ligne = lignes.filter(function (l) { return l.cle === choix; })[0];
    ou.ditColonne = choix === 'dates' || choix === 'partages';
    ou.titre = ligne ? ligne.libelle : null;
    var rangement = /^[cf]:/.test(choix);
    return (
      '<div class="liste-tete">' +
      '<button type="button" class="liste-retour" data-action="retour" aria-label="Retour au sommaire">←</button>' +
      '<div><p class="carte-projet" style="--teinte:' + ech(couleurProjet(projet.cle)) + '">' + ech(projet.nom) + '</p>' +
      '<h2>' + ech(ligne ? ligne.libelle : ABSENTES[choix] || 'Plus là') +
      (ligne ? ' <span class="filtre-compte">' + ligne.compte + '</span>' : '') + '</h2></div></div>' +
      (choix === 'corbeille' ? '<p class="explication">Ce qui est ici s\'efface au bout de 60 jours.</p>' : '') +
      (groupesCartes(groupes, ou) || '<p class="notes-vide">' +
        (VIDES[choix] || (rangement && !ligne ? 'Elle a été supprimée ou renommée.' : 'Rien ici. « + », et tu écris.')) + '</p>')
    );
  }

  // Un groupe seul, du même nom que la liste, ne se redit pas.
  function groupesCartes(groupes, ou) {
    return groupes.map(function (g) {
      return '<section class="groupe-tickets' + (ou.partout ? ' groupe-cherche' : '') + '">' +
        (groupes.length === 1 && g.titre === ou.titre ? ''
          : '<h3 class="titre-groupe"' + (g.couleur ? ' style="--teinte:' + ech(g.couleur) + '"' : '') + '>' + ech(g.titre) +
            ' <span class="filtre-compte">' + g.tickets.length + '</span></h3>') +
        g.tickets.map(function (n) { return ou.carte(n, ou); }).join('') + '</section>';
    }).join('');
  }

  // La place d'un rendez-vous à venir : il n'a pas de colonne.
  var RENDEZ_VOUS = { libelle: 'Rendez-vous', couleur: 'ardoise' };

  // Le projet et la colonne se disent là où la liste ne les dit pas déjà. `ou.jour` : la page « Aujourd'hui »,
  // où la date passe en tête et où le rond devient « C'est fait ».
  function carteTicket(t, ou) {
    var c = Core.colonneDe(t, ou.index);
    var fait = !!c && c.terminale;
    var jete = t.etat === 'corbeille';
    var apercu = apercuDe(t, ou);
    var badge = Core.badgeTicket(t, fait || jete, ou.maintenant);
    return (
      '<article class="carte-tache' + (t.prioritaire && !fait && !jete ? ' carte-tache-prioritaire' : '') +
      (fait ? ' carte-tache-faite' : '') + marqueDe(t.uuid) + (ou.jour ? ' carte-jour' : '') +
      (ou.jour && badge ? ' carte-datee' : '') +
      '" data-ticket="' + ech(t.uuid) + '" data-repere="' + ech(t.uuid) + '">' +
      (jete || ou.jour ? '' : '<button type="button" class="tache-rond" data-action="ticket-rond" data-uuid="' + ech(t.uuid) +
        '" aria-pressed="' + fait + '" aria-label="' + ech((fait ? 'Remettre à faire « ' : 'Terminer « ') + apercu.titre) +
        ' »"><span aria-hidden="true">✓</span></button>') +
      corpsCarte(t, 'tickets', ou, apercu, c || (ou.partout || ou.trouve ? RENDEZ_VOUS : null),
        (ou.jour && badge ? '<span class="carte-quand' + (badge.enRetard ? ' en-retard' : '') + '">' + ech(Core.dateEnMots(t, ou.maintenant)) + '</span>' : ''),
        (badge && !ou.jour ? '<span class="carte-date' + (badge.enRetard ? ' en-retard' : '') + '">' + ech(badge.texte) + '</span>' : '') +
        // Sur « Aujourd'hui », le bloc « Rappels » le dit déjà.
        (t.rappel && !ou.jour ? '<span class="carte-rappel" role="img" aria-label="Rappel sur l\'accueil du Cockpit"></span>' : '')) +
      (ou.jour ? '<button type="button" class="tache-faire" data-action="ticket-rond" data-uuid="' + ech(t.uuid) + '" aria-pressed="' + fait +
        '" aria-label="' + ech(motRond(fait) + ' : ' + apercu.titre) + '">' + motRond(fait) + '</button>' : '') + '</article>'
    );
  }

  // La même, sans rond : une idée ne se termine pas.
  function carteIdee(n, ou) {
    return '<article class="carte-tache' + marqueDe(n.uuid) + '" data-repere="' + ech(n.uuid) + '">' +
      corpsCarte(n, 'idees', ou, apercuDe(n, ou), ou.place(n), '',
        (n.epinglee ? '<span class="carte-epingle">Épinglée</span>' : '') +
        (n.etat === 'archivee' && ou.ditColonne ? '<span class="carte-epingle">De côté</span>' : '')) + '</article>';
  }

  function apercuDe(n, ou) {
    return ou.trouve ? Core.apercuTrouve(n.texte, ou.trouve) : Core.apercuCarte(n.texte);
  }

  // `c` : sa colonne ou sa catégorie ; `quand` et `plus` : ce que la carte dit d'autre, au-dessus et au-dessous.
  function corpsCarte(n, sorte, ou, apercu, c, quand, plus) {
    var ditProjet = !ou.partout && ou.ditProjet !== false && n.cible !== ou.projet;
    var liens = (n.liens || []).length;
    return (
      '<button type="button" class="tache-corps" data-action="note-ouvrir" data-uuid="' + ech(n.uuid) + '" data-sorte="' + sorte + '">' +
      '<span class="date-objet">' + ech(Core.dateHeure(n.modifie_le || n.cree_le)) + '</span>' + quand +
      '<span class="carte-titre">' + ech(apercu.titre) + '</span>' +
      (apercu.suite ? '<span class="carte-suite">' + ech(apercu.suite) + '</span>' : '') +
      '<span class="carte-bas">' +
      (ditProjet
        ? '<span class="carte-projet" style="--teinte:' + ech(couleurProjet(n.cible)) + '">' + ech(n.cible_nom) + '</span>' : '') +
      (ou.ditColonne && c ? '<span class="carte-colonne" style="--teinte:' + ech(Core.teinteColonne(c)) + '">' +
        ech(Core.nomSitue(c, sorte === 'tickets' ? S.colonnes : rangsIdees())) + '</span>' : '') +
      plus + (liens ? '<span>' + pluriel(liens, 'lien') + '</span>' : '') + '</span></button>'
    );
  }

  function motRond(fait) { return fait ? '✓ Fait' : 'C\'est fait'; }

  function boutonEchanger(libelle) {
    return (
      '<button type="button" class="bouton bouton-fort" data-action="echanger"' +
      (S.echangeManuel ? ' disabled' : '') + '>' +
      (S.echangeManuel ? 'Échange en cours…' : libelle) + '</button>'
    );
  }

  // Un PC d'avant n'envoie pas ses tickets avec leur identité : rien à montrer, et rien à créer ici.
  function attenteTickets() {
    return (
      '<section class="bloc bloc-attente"><p class="explication">' +
      (S.liaison
        ? 'Tes tickets arrivent au prochain échange avec le PC, une fois le Cockpit à jour et ouvert.'
        : 'Tes tickets arrivent avec le fichier <code>backlogs.json</code> d\'un Cockpit à jour.') + '</p>' +
      (S.liaison
        ? boutonEchanger('Rafraîchir')
        : '<button type="button" class="bouton bouton-fort" data-action="importer-ref">Charger un fichier du PC</button>') +
      '</section>'
    );
  }

  // -- Un ticket ouvert : le même écran qu'une idée, avec ce qui se règle autour du texte --

  var REGLAGES = ['colonne', 'date_nature', 'date_valeur', 'rappel', 'prioritaire', 'liens', 'partages', 'ordre'];

  function reglagesDe(t) {
    var r = {};
    REGLAGES.forEach(function (cle) { r[cle] = t[cle] === undefined ? null : t[cle]; });
    return r;
  }

  // La colonne du ticket ouvert. `null` : un rendez-vous à venir, ou un projet encore sans colonnes ici.
  function colonneOuverte() {
    return Core.colonneDe(
      { cible: S.cible, colonne: S.reglages.colonne, date_nature: S.reglages.date_nature }, Core.indexColonnes(S.colonnes));
  }

  function estFait() {
    var c = colonneOuverte();
    return !!c && c.terminale;
  }

  function reglagesTicket() {
    var r = S.reglages;
    var rdv = r.date_nature === 'rdv';
    var badge = Core.badgeTicket(r, estFait(), new Date());
    var liens = (r.liens || []).length;
    return (
      '<div class="places">' + choixProjet() + choixColonne() + '</div>' +
      '<div class="reglages">' +
      '<button type="button" class="reglage' + (badge ? ' reglage-pose' : '') + (badge && badge.enRetard ? ' en-retard' : '') +
      '" data-action="ticket-date">' + (badge ? (rdv ? '' : 'Pour le ') + ech(badge.texte) : 'Date') + '</button>' +
      // Jamais sur un rendez-vous : sa date fait déjà sa priorité.
      (rdv ? '' : '<button type="button" class="reglage reglage-prioritaire" data-action="ticket-prioritaire" aria-pressed="' +
        (r.prioritaire === true) + '">Prioritaire</button>') +
      '<button type="button" class="reglage reglage-rappel" data-action="ticket-rappel" aria-pressed="' +
      (r.rappel === true) + '">Rappel</button>' +
      '<button type="button" class="reglage" data-action="ticket-liens">' + (liens ? pluriel(liens, 'lien') : 'Liens') + '</button>' +
      '</div>'
    );
  }

  function choixColonne() {
    var r = S.reglages;
    var choisie = colonneOuverte();
    if (!choisie && r.date_nature === 'rdv') {
      return '<span class="choix-categorie choix-fixe" style="--teinte:#34505A">Rendez-vous</span>';
    }
    return (
      '<label class="choix-categorie" style="--teinte:' + ech(choisie ? Core.teinteColonne(choisie) : '#8A8F94') + '">' +
      '<select data-action="ticket-colonne" aria-label="Colonne"' + (r.date_nature === 'rdv' ? ' disabled' : '') + '>' +
      (choisie ? '' : '<option value="">À faire</option>') + optionsRangees(S.colonnes, S.cible, choisie) +
      '<option value="nouvelle">+ Nouvelle colonne…</option></select></label>'
    );
  }

  function ecranTicket(n) {
    var morceaux = Core.separerIdee(S.texte);
    if (n && n.etat !== 'active') {
      return (
        barreHaut('', '<span class="barre-mention">À la corbeille</span>') +
        '<main class="page-note">' + lieuDates(n) +
        '<h2 class="titre-idee">' + ech(morceaux.titre) + '</h2>' +
        '<div class="tr-rendu note-lue">' + Core.htmlTexteRiche(morceaux.page) + '</div>' + liensIdee(n) + '</main>' +
        '<div class="actions-note"><button type="button" data-action="note-etat" data-etat="active">Remettre</button></div>'
      );
    }
    var fait = estFait();
    return (
      barreHaut('<span id="etat-note"></span>', fait ? '<span class="barre-mention">✓ Fait</span>' : '') +
      '<main class="page-note">' + lieuDates(n) +
      '<div id="reglages-ticket">' + reglagesTicket() + '</div>' +
      '<textarea class="titre-idee" id="idee-titre" rows="1" placeholder="Ce qu\'il y a à faire" aria-label="Titre">' +
      ech(morceaux.titre) + '</textarea>' +
      champRicheHtml('page', 'saisie', morceaux.page, 'Écris ici…', 'saisie-note') +
      '<div id="liens-ticket">' + liensIdee(S.reglages) + '</div>' +
      '</main>' +
      '<div class="actions-note">' +
      '<button type="button" data-action="note-dicter">Dicter</button>' +
      // « Terminé » sur un ticket qu'on est en train d'écrire se prenait pour « j'ai fini d'écrire ».
      '<button type="button" class="action-forte" data-action="' + (S.neuf ? 'ticket-enregistrer">Enregistrer'
        : 'ticket-fait">' + (fait ? 'Remettre à faire' : '✓ Terminé')) + '</button>' +
      '<button type="button" class="action-danger" data-action="note-etat" data-etat="corbeille">Supprimer</button>' +
      '</div>' +
      temoinDictee()
    );
  }

  // Les réglages seuls : le titre et la page gardent leur curseur, et le clavier reste ouvert.
  function repeindreReglages() {
    var place = document.getElementById('reglages-ticket');
    if (place && !place.contains(document.activeElement)) place.innerHTML = reglagesTicket();
    var liens = document.getElementById('liens-ticket');
    if (liens) liens.innerHTML = liensIdee(S.reglages);
  }

  // Un jour, ou un jour et une heure. Rien ne se pose tant que la date n'est pas entière.
  function feuilleDate(f) {
    var rdv = f.nature === 'rdv';
    return (
      '<div class="calque" data-action="feuille-fermer"><div class="feuille" data-stop="1">' +
      '<div class="segments natures" role="radiogroup">' +
      [['echeance', 'À faire pour le'], ['rdv', 'Rendez-vous']].map(function (n) {
        return '<button type="button" class="segment' + (f.nature === n[0] ? ' segment-actif' : '') + '" role="radio" aria-checked="' +
          (f.nature === n[0]) + '" data-action="date-nature" data-cle="' + n[0] + '">' + n[1] + '</button>';
      }).join('') + '</div>' +
      calendrierHtml(f, f.jour) +
      (rdv
        ? '<label class="ligne-heure">Heure <input type="text" class="champ champ-heure" id="ticket-heure" inputmode="numeric" ' +
          'maxlength="5" placeholder="09:30" autocomplete="off" value="' + ech(f.heure) + '"></label>'
        : '') +
      '<button type="button" class="bouton bouton-fort" id="date-valider" data-action="date-valider"' +
      (dateEntiere(f) ? '' : ' disabled') + '>Valider</button>' +
      (S.reglages.date_nature
        ? '<button type="button" class="bouton bouton-danger" data-action="date-retirer">Retirer la date</button>' : '') +
      '<button type="button" class="bouton bouton-doux" data-action="feuille-fermer">Annuler</button>' +
      '</div></div>'
    );
  }

  function dateEntiere(f) {
    return f.jour !== '' && (f.nature !== 'rdv' || Core.heureNormalisee(f.heure) !== '');
  }

  function feuilleLiens(f) {
    return (
      // En haut : le clavier couvre le bas de l'écran.
      '<div class="calque calque-haut" data-action="feuille-fermer"><div class="feuille" data-stop="1">' +
      '<h3 class="feuille-titre">Liens</h3>' + rangeesLiens(f.liens) +
      '<button type="button" class="bouton bouton-fort" data-action="feuille-fermer">Fermer</button>' +
      '</div></div>'
    );
  }

  function calendrierHtml(ou, choisie) {
    return (
      '<div class="cal-entete">' +
      '<button type="button" class="cal-fleche" data-action="cal-mois" data-delta="-1" aria-label="Mois d\'avant">‹</button>' +
      '<span class="cal-titre">' + Core.nomMois(ou.mois) + ' ' + ou.annee + '</span>' +
      '<button type="button" class="cal-fleche" data-action="cal-mois" data-delta="1" aria-label="Mois d\'après">›</button>' +
      '</div>' +
      '<div class="cal-jours">' +
      ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (j) { return '<span class="cal-jour-nom">' + j + '</span>'; }).join('') +
      Core.grilleMois(ou.annee, ou.mois)
        .map(function (c) {
          return (
            '<button type="button" class="cal-case' + (c.horsMois ? ' cal-hors' : '') +
            (c.iso === choisie ? ' cal-choisie' : '') + '" data-action="cal-jour" data-iso="' + c.iso + '">' +
            c.jour + '</button>'
          );
        })
        .join('') +
      '</div>'
    );
  }

  // -- Calques : calendrier, fenêtre du moment, dépôt, confirmation, message --
  function calques() {
    var sortie = '';

    if (S.calendrier) {
      sortie +=
        '<div class="calque" data-action="cal-fermer">' +
        '<div class="feuille" data-stop="1">' + calendrierHtml(S.calendrier, S.fiche.date_valeur) +
        '<button type="button" class="bouton bouton-doux" data-action="cal-fermer">Fermer</button>' +
        '</div></div>';
    }

    if (S.feuille) sortie += feuilleHtml(S.feuille);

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
          ? pluriel(S.depot.nb, 'article') + ' : fichier prêt'
          : S.depot.dit + ' : fichier prêt') +
        '</h3>' +
        '<p class="explication">Le fichier est dans tes <strong>Téléchargements</strong> :</p>' +
        '<p class="depot-fichier">' + ech(S.depot.nom) + '</p>' +
        '<ol class="depot-etapes">' +
        '<li>Ouvre l\'application <strong>Google Drive</strong>.</li>' +
        '<li>Va dans le dossier <strong>synchronisation cockpit</strong>.</li>' +
        '<li>Bouton <strong>+</strong>, puis <strong>Importer</strong>.</li>' +
        '<li>Choisis ce fichier dans tes <strong>Téléchargements</strong>.</li>' +
        '<li>C\'est tout : le Cockpit ouvert sur le PC le lit tout seul.</li>' +
        '</ol>' +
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

    return sortie + messageHtml();
  }

  // Ce que range l'écran du moment, et pour quel projet.
  function rangementMontre() {
    return { sorte: PLACES[S.ecran], cible: projetMontre(S.ecran).cle };
  }

  // -- Catégories d'idées et colonnes de tickets : un nom et une couleur, une famille, où va ce qu'elles
  // portent. Les mêmes fenêtres pour les deux ; `sorte` dit laquelle, et ceci ce qui change : --
  var RANGS = {
    categories: {
      nom: 'catégorie', contenu: 'idees', max: Core.CATEGORIES_MAX,
      // Celle qui reçoit par défaut.
      autres: Core.categorieAccueil,
      placeDe: function () { return Core.placeurIdees(S.categories); },
    },
    colonnes: {
      nom: 'colonne', contenu: 'tickets', max: Core.COLONNES_MAX,
      autres: function (colonnes) { return colonnes.filter(ordinaire)[0] || null; },
      placeDe: function () {
        var index = Core.indexColonnes(S.colonnes);
        return function (t) { return Core.colonneDe(t, index); };
      },
    },
  };

  function rangsDuProjet(sorte, cible) {
    return S[sorte].filter(function (c) { return c.cible === cible && c.etat !== 'supprimee'; });
  }

  // « Fait » ne se renomme pas et ne se supprime pas.
  function ordinaire(c) { return !c.terminale; }

  function categorieNommee(sorte, uuid) {
    return S[sorte].filter(function (c) { return c.uuid === uuid && c.etat !== 'supprimee'; })[0] || null;
  }

  // Ses idées ou ses tickets actifs : les seuls qu'une suppression peut mettre à la corbeille.
  function activesDe(sorte, rang) {
    var place = RANGS[sorte].placeDe();
    return S[RANGS[sorte].contenu].filter(function (n) {
      return n.etat === 'active' && n.cible === rang.cible && place(n) === rang;
    });
  }

  function nbDe(sorte, n) {
    return pluriel(n, NOMS[RANGS[sorte].contenu]);
  }

  // Ce que valent les noms tapés : un nom déjà pris donne la catégorie qui le porte ; en renommer une ne
  // les réunit pas toute seule. `pourquoi` : ce qui manque encore pour que le bouton s'allume.
  function etatSaisie(f) {
    if (f.quoi === 'famille') return etatFamille(f);
    var nom = Core.nomPropre(f.nom);
    var pourquoi = nom === '' ? 'Donne-lui un nom.' : '';
    // Seule dans une famille de son nom, une même ligne vaut pour les deux : les deux changent de nom, sans
    // quoi la ligne se dédouble.
    var ensemble = !!f.confondue && !f.familleNeuve && f.famille === f.confondue;
    var voulue = ensemble ? familleVoulue(f.sorte, f.cible, nom, f.confondue) : familleVoulue(f.sorte, f.cible, f.famille);
    var famille = voulue.nom;
    var jumelle = Core.colonneDuNom(rangsDuProjet(f.sorte, f.cible), f.nom, famille);
    var modifiee = f.uuid ? categorieNommee(f.sorte, f.uuid) : null;
    var bouton = f.uuid ? 'Enregistrer' : 'Créer';
    if (!jumelle || (modifiee && jumelle.uuid === f.uuid)) {
      return {
        nom: nom, famille: famille, bouton: bouton, possible: nom !== '', pourquoi: pourquoi,
        mot: !ensemble || nom === '' || famille === f.confondue ? ''
          : voulue.connue ? '« ' + famille + ' » est déjà une famille : elle la rejoindra.' : 'Sa famille, « ' + f.confondue + ' », change de nom avec elle.',
      };
    }
    if (!f.uuid) {
      return {
        nom: nom, bouton: 'Prendre celle-ci', existante: jumelle, possible: true, pourquoi: '',
        mot: '« ' + jumelle.libelle + ' » existe déjà : c\'est elle qui sera prise.',
      };
    }
    return {
      nom: nom, bouton: bouton, possible: false, pourquoi: '',
      mot: '« ' + jumelle.libelle + ' » existe déjà' + (jumelle.famille ? ' dans « ' + jumelle.famille + ' »' : '') +
        '. Pour les réunir, supprime « ' + (modifiee ? modifiee.libelle : '') +
        ' » et range ses ' + NOMS[RANGS[f.sorte].contenu] + 's dans « ' + jumelle.libelle + ' ».',
    };
  }

  // Une famille n'existe que si une catégorie la porte : il en faut une, cochée ou écrite. `f.ancienne` : celle
  // qu'on modifie ; ce qu'on y décoche se retrouve sans famille.
  function etatFamille(f) {
    var r = RANGS[f.sorte];
    var siennes = rangsDuProjet(f.sorte, f.cible).filter(ordinaire);
    var famille = familleVoulue(f.sorte, f.cible, f.nom, f.ancienne);
    var neuve = Core.nomPropre(f.neuve);
    var cochees = siennes.filter(function (c) { return f.cochees.indexOf(c.uuid) !== -1; });
    var sorties = !f.ancienne ? [] : siennes.filter(function (c) { return c.famille === f.ancienne && cochees.indexOf(c) === -1; });
    function deux(noms) {
      var plis = noms.map(Core.replierTexte);
      return noms.filter(function (nom, i) { return plis.indexOf(plis[i]) !== i; })[0];
    }
    function nomDe(c) { return c.libelle; }
    var double = deux(siennes.filter(function (c) { return cochees.indexOf(c) !== -1 || (famille.connue && c.famille === famille.nom); })
      .map(nomDe).concat(neuve || []));
    var doubleSans = sorties.length === 0 ? undefined
      : deux(siennes.filter(function (c) { return cochees.indexOf(c) === -1 && (!c.famille || sorties.indexOf(c) !== -1); }).map(nomDe));
    var pourquoi = !famille.nom ? 'Donne un nom à la famille.'
      : cochees.length === 0 && !neuve ? 'Coche au moins une ' + r.nom + (f.ancienne ? ', ou supprime la famille.' : ', ou écris-en une nouvelle.')
        : double ? 'Il y aurait deux « ' + double + ' » dans cette famille : ' + (cochees.length > 1 ? 'décoche-en une.' : 'change un des deux noms.')
          : doubleSans ? 'Il y aurait deux « ' + doubleSans + ' » sans famille : garde celle-ci cochée.'
            : neuve && siennes.length >= r.max ? 'Un projet a ' + r.max + ' ' + r.nom + 's au plus : coche-en qui existent déjà.' : '';
    return {
      nom: famille.nom, connue: famille.connue, cochees: cochees, sorties: sorties, neuve: neuve, possible: pourquoi === '', pourquoi: pourquoi,
      bouton: f.ancienne ? 'Enregistrer' : famille.connue ? 'Les y ranger' : 'Créer la famille',
      mot: !famille.connue ? '' : '« ' + famille.nom + ' » existe déjà : elles ' + (f.ancienne ? 'seront réunies.' : 'la rejoindront.'),
    };
  }

  function famillesDe(sorte, cible) {
    return Core.rangeesColonnes(S[sorte], cible).familles.map(function (f) { return f.nom; }).filter(Boolean);
  }

  // Le nom qu'aura une famille : celui d'une qui existe, si c'est le même aux accents et aux majuscules près.
  function familleVoulue(sorte, cible, brut, sauf) {
    var nom = Core.famillePropre(brut);
    var connue = nom && famillesDe(sorte, cible).filter(function (x) {
      return x !== sauf && Core.replierTexte(x) === Core.replierTexte(nom);
    })[0];
    return { nom: connue || nom, connue: !!connue };
  }

  function feuilleHtml(f) {
    return f.quoi === 'date' ? feuilleDate(f) : f.quoi === 'liens' ? feuilleLiens(f)
      : f.quoi === 'famille' ? feuilleFamille(f) : feuilleCategories(f);
  }

  function feuilleCategories(f) {
    var r = RANGS[f.sorte];
    var siennes = rangsDuProjet(f.sorte, f.cible);
    if (f.quoi === 'saisie') {
      var saisie = etatSaisie(f);
      return (
        // En haut : le clavier couvre le bas de l'écran.
        '<div class="calque calque-haut"><div class="feuille" data-stop="1">' +
        '<h3 class="feuille-titre">' + (f.uuid ? 'Modifier la ' : 'Nouvelle ') + r.nom + '</h3>' +
        champNom(f, 'Nom de la ' + r.nom, saisie) +
        choixFamille(f) +
        '<div class="palette" role="group" aria-label="Couleur">' + Object.keys(Core.COULEURS).map(function (cle) {
          return '<button type="button" data-action="categorie-couleur" data-cle="' + cle + '" aria-label="' + cle +
            '" aria-pressed="' + (cle === f.couleur) + '" style="--teinte:' + Core.COULEURS[cle] + '"></button>';
        }).join('') + '</div>' +
        boutonValider(saisie) +
        (!f.uuid ? '' : siennes.filter(ordinaire).length > 1
          ? '<button type="button" class="bouton bouton-danger" data-action="categorie-supprimer">Supprimer cette ' + r.nom + '</button>'
          : '<p class="explication">Un projet garde toujours une ' + r.nom + ' : celle-ci ne se supprime pas.</p>') +
        '<button type="button" class="bouton bouton-doux" data-action="feuille-retour">Annuler</button>' +
        '</div></div>'
      );
    }
    var c = categorieNommee(f.sorte, f.uuid);
    var nb = c ? activesDe(f.sorte, c).length : 0;
    var autres = siennes.filter(function (x) { return x.uuid !== f.uuid; });
    var recoit = autres.filter(function (x) { return x.uuid === f.vers; })[0] || r.autres(autres);
    var deCote = c && f.sorte === 'categories' && S.idees.some(function (n) {
      return n.etat === 'archivee' && n.cible === c.cible && categorieDe(n) === c;
    });
    return (
      '<div class="calque"><div class="feuille" data-stop="1">' +
      '<h3 class="feuille-titre">Supprimer « ' + ech(c ? c.libelle : '') + ' » ?</h3>' +
      '<p class="explication">Que faire de ' + (nb === 1 ? 'son ' + NOMS[r.contenu] : 'ses ' + nbDe(f.sorte, nb)) + ' ?</p>' +
      '<div class="destinations" role="radiogroup">' + autres.map(function (x) {
        return destination(x.uuid, 'Dans « ' + Core.nomColonne(x) + ' »' + (x.famille && !x.terminale ? ' · ' + x.famille : ''),
          f.vers === x.uuid, Core.teinteColonne(x));
      }).join('') + destination('', 'À la corbeille', f.vers === null, null) + '</div>' +
      (deCote && recoit ? '<p class="explication">Celles de côté y restent, sous « ' + ech(recoit.libelle) + ' ».</p>' : '') +
      '<button type="button" class="bouton bouton-danger" data-action="categorie-supprimer-oui">Supprimer la ' + r.nom + '</button>' +
      '<button type="button" class="bouton bouton-doux" data-action="feuille-retour">Annuler</button>' +
      '</div></div>'
    );
  }

  function majuscule(mot) {
    return mot.charAt(0).toUpperCase() + mot.slice(1);
  }

  function champNom(f, invite, saisie) {
    return '<input class="champ" id="categorie-nom" autocomplete="off" placeholder="' + invite + '" aria-label="' + invite +
      '" maxlength="' + (f.quoi === 'famille' || f.confondue ? 40 : 80) + '" value="' + ech(f.nom) + '">' +
      '<p class="categorie-mot" id="categorie-mot">' + ech(saisie.mot) + '</p>';
  }

  // Un bouton grisé dit pourquoi.
  function boutonValider(saisie) {
    return '<button type="button" class="bouton bouton-fort" id="categorie-valider" data-action="categorie-valider"' +
      (saisie.possible ? '' : ' disabled') + '>' + saisie.bouton + '</button>' +
      '<p class="pourquoi" id="categorie-pourquoi">' + ech(saisie.pourquoi) + '</p>';
  }

  // Ce qu'on tape ou coche change le bouton et ce qu'il dit, sans redessiner : le clavier reste ouvert.
  function repeindreSaisie() {
    var saisie = etatSaisie(S.feuille);
    var valider = document.getElementById('categorie-valider');
    document.getElementById('categorie-mot').textContent = saisie.mot;
    document.getElementById('categorie-pourquoi').textContent = saisie.pourquoi;
    valider.textContent = saisie.bouton;
    valider.disabled = !saisie.possible;
  }

  // La famille d'une colonne ou d'une catégorie : une qui existe, aucune, ou un nom neuf.
  function choixFamille(f) {
    function pastille(cle, texte) {
      return '<button type="button" class="pastille-famille" role="radio" data-action="colonne-famille" data-cle="' + ech(cle) + '" aria-checked="' +
        (cle === (f.familleNeuve ? '+' : f.famille || '')) + '">' + ech(texte) + '</button>';
    }
    return (
      '<p class="explication">Sa famille :</p>' +
      '<div class="pastilles-famille" role="radiogroup" aria-label="Famille de la ' + RANGS[f.sorte].nom + '">' +
      famillesDe(f.sorte, f.cible).map(function (nom) { return pastille(nom, nom); }).join('') +
      pastille('', 'Sans famille') + pastille('+', '+ Nouvelle famille') + '</div>' +
      '<input class="champ champ-famille" id="colonne-famille" autocomplete="off" maxlength="40"' + (f.familleNeuve ? '' : ' hidden') +
      ' placeholder="Nom de la famille" aria-label="Nom de la famille" value="' + ech(f.familleNeuve ? f.famille : '') + '">'
    );
  }

  // Sans redessiner : le clavier du nom reste ouvert.
  function choisirFamille(cle) {
    var champ = document.getElementById('colonne-famille');
    S.feuille.familleNeuve = cle === '+';
    S.feuille.famille = cle === '+' ? champ.value : cle;
    champ.hidden = cle !== '+';
    racine().querySelectorAll('.pastille-famille').forEach(function (p) { p.setAttribute('aria-checked', String(p.dataset.cle === cle)); });
    if (cle === '+') champ.focus();
    repeindreSaisie();
  }

  // Une famille, neuve ou non : son nom, et ce qu'elle range.
  function feuilleFamille(f) {
    var saisie = etatSaisie(f);
    var r = RANGS[f.sorte];
    var invite = '+ Ajouter une ' + r.nom;
    var rangees = Core.rangeesColonnes(S[f.sorte], f.cible).familles.reduce(function (liste, famille) { return liste.concat(famille.colonnes); }, []);
    // Les siennes d'abord.
    var siennes = f.ancienne ? rangees.filter(function (c) { return c.famille === f.ancienne; }) : [];
    return (
      '<div class="calque calque-haut"><div class="feuille" data-stop="1">' +
      '<h3 class="feuille-titre">' + (f.ancienne ? 'Modifier la famille' : 'Nouvelle famille') + '</h3>' + champNom(f, 'Nom de la famille', saisie) +
      '<p class="explication">Ce qu\'elle range :</p>' +
      (rangees.length === 0 ? '' : '<div class="destinations cases-famille" role="group" aria-label="' + majuscule(r.nom) + 's à y ranger">' +
        siennes.concat(rangees.filter(function (c) { return siennes.indexOf(c) === -1; })).map(function (c) {
          return destination(c.uuid, c.libelle + (c.famille && c.famille !== f.ancienne ? ' · ' + c.famille : ''), f.cochees.indexOf(c.uuid) !== -1,
            Core.teinteColonne(c), true);
        }).join('') + '</div>') +
      '<input class="champ" id="famille-contenu" autocomplete="off" maxlength="80" placeholder="' + invite + '" aria-label="' + invite +
      '" value="' + ech(f.neuve) + '">' +
      boutonValider(saisie) +
      (!f.ancienne ? '' : '<button type="button" class="bouton bouton-danger" data-action="famille-supprimer">Supprimer la famille</button>' +
        '<p class="explication">La supprimer garde ses ' + r.nom + 's et leurs ' + NOMS[r.contenu] + 's.</p>') +
      '<button type="button" class="bouton bouton-doux" data-action="feuille-retour">Annuler</button>' +
      '</div></div>'
    );
  }

  // `multiple` : on en coche plusieurs ; sinon, une seule.
  function destination(cle, texte, choisie, couleur, multiple) {
    return '<button type="button" class="destination" role="' + (multiple ? 'checkbox' : 'radio') + '" aria-checked="' + choisie +
      '" data-action="' + (multiple ? 'famille-case' : 'categorie-vers') + '" data-cle="' + ech(cle) + '"' + (couleur ? ' style="--teinte:' + ech(couleur) + '"' : '') +
      '>' + ech(texte) + '</button>';
  }

  function messageHtml() {
    if (!S.message) return '';
    return (
      '<div class="message message-' + S.tonMessage + '" role="status">' + ech(S.message) +
      (S.annuler ? '<button type="button" class="message-annuler" data-action="annuler">Annuler</button>' : '') +
      '</div>'
    );
  }

  var feuilleMontree = null;
  function render() {
    // La position de défilement survit au re-rendu (avenant A2) : sans cela, la fermeture
    // du clavier ou un contenu un instant plus court faisait remonter la page au premier
    // appui. Les remontées volontaires appellent scrollTo APRÈS render.
    var defilement = window.scrollY;
    var filtres = defilementFiltres();
    // Une fenêtre de catégories garde sa place, et la retrouve quand on y revient.
    var feuille = racine().querySelector('.feuille');
    if (feuille && feuilleMontree) feuilleMontree.haut = feuille.scrollTop;
    var dessus = S.ecran === 'note' ? ecranNote()
      : S.ecran === 'echanges' ? ecranEchanges()
        : S.ecran === 'liaison' ? ecranLiaison() : null;
    racine().innerHTML = (dessus !== null
      ? dessus
      : entete() + '<main class="contenu contenu-onglet">' +
        (S.vues[S.ecran] ? ecranNotes() : ecranCourses()) +
        '</main>' + onglets()) + calques();
    defilementFiltres(filtres);
    feuilleMontree = S.feuille;
    if (S.feuille && S.feuille.haut) racine().querySelector('.feuille').scrollTop = S.feuille.haut;
    window.scrollTo(0, defilement);
    accorderBientot();
  }

  // Où en est chaque rangée de filtres. À remettre après un redessin ; une rangée qui apparaît se
  // place sur le filtre choisi, s'il est hors de l'écran.
  function defilementFiltres(remettre) {
    var positions = {};
    racine().querySelectorAll('.filtres').forEach(function (rangee) {
      var cle = rangee.dataset.rangee;
      var choisie = rangee.querySelector('.filtre-actif');
      if (remettre) {
        rangee.scrollLeft = remettre[cle] !== undefined ? remettre[cle]
          : choisie && choisie.offsetLeft + choisie.offsetWidth > rangee.offsetLeft + rangee.clientWidth
            ? choisie.offsetLeft - rangee.offsetLeft - 16 : 0;
      }
      positions[cle] = rangee.scrollLeft;
    });
    return positions;
  }

  // La liste seule : le champ de recherche garde son curseur et le clavier reste ouvert.
  function repeindreListe() {
    var liste = document.getElementById('liste-notes');
    if (!liste) return;
    var filtres = defilementFiltres();
    liste.innerHTML = listeNotes();
    defilementFiltres(filtres);
    var chiffre = document.getElementById('chiffre-jour');
    if (chiffre) chiffre.innerHTML = chiffreDuJour();
  }

  // ==========================================================================
  // Écran 5 : COURSES (SPEC_courses_vivantes du 25-12-2026)
  //
  // Deux vues : « Mes articles », où l'on coche, et « Ma liste », celle qu'on tient en magasin. Cocher met
  // dans la liste, ici et au PC : rien à envoyer. Les gestes d'ici vivent dans `S.etatsCourses`, à côté du
  // fichier du PC, jusqu'à ce que ce fichier les montre (`core.js`, « COURSES »).
  // ==========================================================================

  /** Les articles tels qu'on doit les VOIR. Tout passe par ici, jamais par `S.courses.articles`. */
  function articlesCourses() {
    return S.courses ? Core.vueCourses(S.courses.articles, S.etatsCourses) : [];
  }

  function cochesCourses() {
    return articlesCourses().filter(function (a) { return a.coche; });
  }

  // Un geste part après quelques secondes de calme : cocher dix articles ne fait qu'un envoi.
  var CALME_COURSES = 3000;
  // Un envoi du téléphone est lu en moins d'une minute quand le PC est allumé. Si le PC a réécrit son fichier
  // dix minutes APRÈS un départ sans montrer le geste, l'envoi s'est perdu en route.
  var PERDU_APRES = 10 * 60000;
  var gesteCoursesLe = 0;
  var minuteurCourses = null;
  var fileCourses = Promise.resolve();

  /** Le même geste sur un ou plusieurs articles. */
  function changerCourses(uuids, geste) {
    var tout = Object.assign({}, S.etatsCourses);
    articlesCourses().forEach(function (a) {
      if (uuids.indexOf(a.uuid) !== -1) tout[a.uuid] = Core.gesteCourse(a, tout[a.uuid], geste);
    });
    S.etatsCourses = tout;
    garderCourses();
    if (geste.coche !== undefined) oublierPasses();
    gesteCoursesLe = Date.now();
    clearTimeout(minuteurCourses);
    minuteurCourses = setTimeout(echanger, CALME_COURSES + 100);
  }

  // ⚠️ L'appli peut être ouverte deux fois (l'icône et Chrome) : on n'écrit jamais par-dessus les gestes de
  // l'autre, on les réunit.
  function garderCourses() {
    fileCourses = fileCourses
      .then(function () {
        return Promise.all([Store.lireMeta('courses_etats', null), Store.lireMeta('courses_attendues', '')]);
      })
      .then(function (r) {
        var reunis = Core.fusionnerEtats(S.etatsCourses, r[0]);
        S.etatsCourses = S.courses ? Core.menageEtats(S.courses.articles, reunis) : reunis;
        var enRoute = S.boite.some(function (f) { return f.courses; });
        if (S.courses && r[1] && S.courses.genere_le > r[1] && !enRoute) {
          S.etatsCourses = Core.etatsARedire(S.etatsCourses);
        }
        return Store.ecrireMeta('courses_etats', S.etatsCourses);
      })
      .catch(function () {});
    return fileCourses;
  }

  // « Pas trouvé au drive, je le prends sur place » ne vaut que pour cette course.
  function oublierPasses() {
    var reste = {};
    cochesCourses().forEach(function (a) { if (S.passesCourses[a.uuid]) reste[a.uuid] = true; });
    if (Object.keys(reste).length === Object.keys(S.passesCourses).length) return;
    S.passesCourses = reste;
    garderPasses();
  }

  // Ce que l'autre fenêtre a changé se montre dès que le doigt est levé.
  function coursesBientot() {
    if (S.ecran === 'courses' && S.courses && !ecranOccupe()) render();
  }

  function garderPasses() {
    Store.ecrireMeta('courses_passes', S.passesCourses).catch(function () {});
  }

  function lotCoursesDuMoment() {
    var maintenant = new Date();
    var uuid = Core.uuid();
    return {
      nom: Core.cochesFilename(uuid, maintenant),
      json: Core.documentJson(Core.lotCourses(S.etatsCourses, uuid, Core.horodatage(maintenant))),
      nb: Object.keys(S.etatsCourses).length,
    };
  }

  // Ce qui est parti est marqué, sauf ce qui a encore bougé entre-temps.
  function marquerCoursesParties(parties) {
    S.etatsCourses = Core.fusionnerEtats(S.etatsCourses, parties);
    var attendues = Core.horodatage(new Date(Date.now() + PERDU_APRES));
    return Store.ecrireMeta('courses_attendues', attendues).then(garderCourses);
  }

  /** Relié au PC : ce qui a changé entre dans la boîte d'envoi, une fois le calme revenu. */
  function coursesEnBoite() {
    if (!S.courses || !S.courses.vivantes || Core.nbEtatsAEnvoyer(S.etatsCourses) === 0) return Promise.resolve();
    if (document.visibilityState === 'visible' && Date.now() - gesteCoursesLe < CALME_COURSES) return Promise.resolve();
    var lot = lotCoursesDuMoment();
    var parties = Core.etatsPartis(S.etatsCourses);
    // Il redit tout ce que disaient les précédents : un seul attend le réseau.
    S.boite = S.boite.filter(function (f) { return !f.courses; });
    return mettreDansLaBoite(lot.nom, lot.json, true).then(function () { return marquerCoursesParties(parties); });
  }

  function ecranCourses() {
    if (!S.courses) {
      return (
        '<section class="bloc">' +
        '<p class="explication">Tes articles ne sont pas encore là. ' +
        (S.liaison
          ? 'Ils arrivent du PC tout seuls.'
          : 'Reçois-les du PC : <strong>' + ech(Core.NOM_FICHIER_PC) + '</strong>, dans le dossier ' +
            '« synchronisation cockpit » de Google Drive.') +
        '</p>' +
        (S.liaison
          ? boutonEchanger('Recevoir maintenant')
          : boutonRecevoirCourses()) +
        '</section>'
      );
    }
    var n = cochesCourses().length;
    var vue = function (cle, libelle) {
      return '<button type="button" class="courses-vue' + (S.vueCourses === cle ? ' courses-vue-active' : '') +
        '" data-action="courses-vue" data-cible="' + cle + '" aria-pressed="' + (S.vueCourses === cle) + '">' +
        libelle + '</button>';
    };
    return (
      '<div class="courses-vues">' + vue('articles', 'Mes articles') + vue('liste', 'Ma liste (' + n + ')') + '</div>' +
      (S.courses.vivantes
        ? ''
        : '<p class="explication">Le Cockpit du PC n\'est pas à jour : tes coches restent ici en attendant.</p>') +
      (S.vueCourses === 'liste' ? vueMaListe(n) : vueMesArticles(n)) +
      (S.liaison ? '' : blocFichiersCourses())
    );
  }

  // Une seule rangée, et « Tout décocher » à droite : la première coche ne pousse rien sous le doigt.
  function rangeeCourses(gauche, n) {
    return '<p class="courses-rangee">' + gauche +
      (n > 0
        ? '<button type="button" class="courses-tout" data-action="courses-tout-decocher">Tout décocher</button>'
        : '') + '</p>';
  }

  // ---- Mes articles ----

  function vueMesArticles(n) {
    return (
      '<input type="search" class="champ champ-recherche" placeholder="Chercher un article" ' +
      'aria-label="Chercher un article" data-action="courses-recherche" value="' + ech(S.rechercheCourses) + '">' +
      rangeeCourses('<button type="button" class="filtre courses-rapides' +
        (S.rapidesCourses ? ' courses-rapides-actif' : '') + '" data-action="courses-rapides" aria-pressed="' +
        S.rapidesCourses + '">Repas rapides</button>', n) +
      '<div id="courses-articles">' + magasinsCourses() + '</div>' +
      '<p class="indicateur">' + S.courses.articles.length + ' articles, reçus du PC le ' +
      ech(Core.horodatageFr(S.courses.genere_le)) + '</p>'
    );
  }

  function magasinsDuMoment() {
    return Core.grouperCourses(
      Core.filtrerCourses(articlesCourses(), S.rechercheCourses, S.rapidesCourses),
      S.courses.themes, S.courses.enseignes,
    );
  }

  // Une recherche ouvre tous les magasins : ce qu'on cherche ne doit pas rester plié. Sinon, au premier
  // passage, seul le premier est ouvert.
  function magasinOuvert(cle, rang) {
    if (S.rechercheCourses.trim() !== '') return true;
    return S.magasinsOuverts ? !!S.magasinsOuverts[cle] : rang === 0;
  }

  function magasinsCourses() {
    var magasins = magasinsDuMoment();
    if (magasins.length === 0) return '<p class="vide">Aucun article ne correspond.</p>';
    return magasins.map(function (m, rang) {
      var ouvert = magasinOuvert(m.cle, rang);
      var coches = 0;
      m.themes.forEach(function (t) { coches += t.articles.filter(function (a) { return a.coche; }).length; });
      return (
        '<section class="courses-magasin">' +
        '<button type="button" class="courses-magasin-tete" data-action="courses-plier" data-cible="' + ech(m.cle) +
        '" aria-expanded="' + ouvert + '">' + (ouvert ? '▾ ' : '▸ ') + ech(m.libelle) +
        '<small>' + (coches > 0 ? coches + (coches === 1 ? ' coché · ' : ' cochés · ') : '') + m.total + '</small></button>' +
        (ouvert
          ? m.themes.map(function (t) {
              return '<h3 class="courses-rayon">' + ech(t.theme) + '</h3><div class="courses-lignes">' +
                t.articles.map(ligneArticleTel).join('') + '</div>';
            }).join('')
          : '') +
        '</section>'
      );
    }).join('');
  }

  function caseCourse(pleine) {
    return '<span class="course-case" aria-hidden="true">' + (pleine ? '✓' : '') + '</span>';
  }

  function texteCourse(nom, quantite, badges, details, prix) {
    return (
      '<span class="course-texte"><span class="course-nom"><b>' + ech(nom) + '</b>' +
      (quantite ? ' <span class="course-quantite">' + ech(quantite) + '</span>' : '') + badges + '</span>' +
      details.filter(Boolean).map(function (d) { return '<span class="course-detail">' + ech(d) + '</span>'; }).join('') +
      '</span>' + (prix ? '<span class="course-prix">' + ech(prix) + '</span>' : '')
    );
  }

  function badgeCourse(texte, classe) {
    return ' <span class="badge-genre ' + classe + '">' + ech(texte) + '</span>';
  }

  function badgeRupture(date) {
    return date ? badgeCourse('rupture ' + Core.jourFrancaisCourses(date), 'badge-rupture') : '';
  }

  // ⚠️ La hauteur ne change jamais à la coche (demande du 19-08-2026) : « ⋯ » garde sa place, caché, et la
  // précision ne s'ouvre que si on la demande.
  function ligneArticleTel(a) {
    var enseignes = S.courses.enseignes;
    var ailleurs = a.coche && a.coche_enseigne_id !== null && a.coche_enseigne_id !== undefined;
    var volet = a.volet === 'drive_en_ligne' ? 'drive_en_ligne' : 'sur_place';
    return (
      '<div class="course' + (a.coche ? ' course-oui' : '') + '">' +
      '<button type="button" class="course-clic" data-action="courses-cocher" data-cible="' + ech(a.uuid) +
      '" aria-pressed="' + !!a.coche + '">' + caseCourse(a.coche) +
      texteCourse(a.nom, a.quantite,
        (a.repas_rapide ? badgeCourse('rapide', '') : '') +
        badgeRupture(String(a.indisponible_le || '').trim()) +
        // Seulement quand il fait exception à son magasin : le marquer partout cacherait l'exception.
        (volet !== Core.voletDe(enseignes, a.enseigne_id)
          ? badgeCourse(volet === 'drive_en_ligne' ? 'drive' : 'sur place', 'badge-volet') : '') +
        (ailleurs ? badgeCourse('→ ' + Core.libelleEnseigne(enseignes, a.coche_enseigne_id), 'badge-detour') : ''),
        [a.commentaire, a.enseigne_detail, a.remarque],
        (a.prix || {})[String(ailleurs ? a.coche_enseigne_id : a.enseigne_id)]) +
      '</button>' +
      boutonPreciser(a.uuid, a.nom, a.coche) +
      (a.coche && S.saisieCourses === a.uuid ? saisieCourse(a, false) : '') +
      '</div>'
    );
  }

  function boutonPreciser(uuid, nom, montre) {
    return '<button type="button" class="course-geste' + (montre ? '' : ' course-geste-cache') +
      '" data-action="courses-preciser" data-cible="' + ech(uuid) + '" aria-label="Préciser ' + ech(nom) + '">⋯</button>';
  }

  /** Quantité, commentaire et magasin, pour cette course seulement : la fiche de l'article ne bouge pas. */
  function saisieCourse(a, dansLaListe) {
    var champ = function (action, libelle, valeur) {
      return '<input type="text" class="champ" placeholder="' + libelle + '" aria-label="' + libelle + ' de ' +
        ech(a.nom) + '" data-action="' + action + '" data-cible="' + ech(a.uuid) + '" value="' + ech(valeur || '') + '">';
    };
    return (
      '<div class="course-saisie">' +
      champ('courses-quantite', 'Quantité', a.quantite) +
      champ('courses-commentaire', 'Commentaire', a.commentaire) +
      '<select class="champ" data-action="courses-enseigne" data-cible="' + ech(a.uuid) + '" aria-label="Où acheter ' +
      ech(a.nom) + ' cette fois">' +
      '<option value="">Où : ' + ech(Core.libelleEnseigne(S.courses.enseignes, a.enseigne_id)) + '</option>' +
      S.courses.enseignes
        .filter(function (e) { return e.achetable && e.id !== a.enseigne_id; })
        .map(function (e) {
          return '<option value="' + ech(e.id) + '"' + (a.coche_enseigne_id === e.id ? ' selected' : '') + '>plutôt ' +
            ech(e.libelle) + '</option>';
        })
        .join('') +
      '</select>' +
      '<div class="course-saisie-boutons">' +
      (dansLaListe
        ? '<button type="button" class="bouton bouton-doux" data-action="courses-retirer" data-cible="' + ech(a.uuid) +
          '">Retirer</button>'
        : '') +
      '<button type="button" class="bouton bouton-fort" data-action="courses-fermer-saisie">OK</button></div>' +
      '</div>'
    );
  }

  // ---- Ma liste, celle qu'on tient en magasin ----

  function vueMaListe(n) {
    var articles = articlesCourses();
    var pris = articles.filter(function (a) { return a.pris; }).length;
    var groupes = Core.listeCourses(articles, S.courses.enseignes, S.passesCourses);
    if (groupes.length === 0) return '<p class="vide">Ta liste est vide. Coche un article : il arrive ici.</p>';
    var parUuid = {};
    articles.forEach(function (a) { parUuid[a.uuid] = a; });
    var passes = Object.keys(S.passesCourses).length;
    return (
      rangeeCourses('<span>' + pris + ' sur ' + n + ' pris</span>', n) +
      (passes > 0
        ? '<p class="explication">' + passes + (passes === 1 ? ' article passé' : ' articles passés') +
          ' du drive au magasin, sur ce téléphone seulement.</p>'
        : '') +
      groupes.map(function (g) {
        var prisIci = g.lignes.filter(function (l) { return l.pris; }).length;
        return (
          '<h3 class="courses-groupe">' + ech(g.magasin) + ' · ' + g.lieu + ' <small>' + prisIci + ' sur ' +
          g.lignes.length + '</small></h3><div class="courses-lignes">' +
          g.lignes.map(function (l) { return ligneListe(l, parUuid[l.uuid]); }).join('') + '</div>'
        );
      }).join('')
    );
  }

  // « Ma liste » et « Mes articles » : comme deux onglets, on retrouve chacun où on l'a laissé.
  function changerVueCourses(vue) {
    if (vue === S.vueCourses) {
      oublierPrecision();
      render();
      window.scrollTo(0, 0);
      return;
    }
    for (var rang = chemin.length - 1; rang >= 0 && chemin[rang].ecran === 'courses'; rang--) {
      if (chemin[rang].reste.vueCourses === vue) return revenirA(rang);
    }
    oublierPrecision();
    avancer();
    Object.assign(S, { vueCourses: vue, saisieCourses: null });
    render();
    window.scrollTo(0, 0);
  }

  // La précision ouverte sous un article. Refermée, la page reste où elle est.
  function oublierPrecision() {
    if (S.saisieCourses && chemin.length > 0 && chemin[chemin.length - 1].ecran === 'courses' && !chemin[chemin.length - 1].reste.saisieCourses) {
      chemin.pop();
      accorderBientot();
    }
    S.saisieCourses = null;
  }

  function fermerPrecision() {
    oublierPrecision();
    render();
  }

  // ⚠️ « Pris » ne décoche rien : « je le veux » et « je l'ai » sont deux gestes.
  function ligneListe(l, article) {
    return (
      '<div class="course' + (l.pris ? ' course-oui course-prise' : '') + '">' +
      '<button type="button" class="course-clic" data-action="courses-pris" data-cible="' + ech(l.uuid) +
      '" aria-pressed="' + l.pris + '">' + caseCourse(l.pris) +
      texteCourse(l.nom, l.quantite,
        (l.passe ? badgeCourse('passé au magasin', '') : '') + badgeRupture(l.rupture),
        [l.commentaire, l.detail, l.remarque], l.prix) +
      '</button>' +
      (l.drive
        ? '<button type="button" class="course-geste" data-action="courses-passer" data-cible="' + ech(l.uuid) +
          '" aria-label="' + (l.passe ? 'Remettre au drive : ' : 'Acheter sur place : ') + ech(l.nom) + '">' +
          (l.passe ? '↩' : '🛒') + '</button>'
        : '') +
      boutonPreciser(l.uuid, l.nom, true) +
      (S.saisieCourses === l.uuid ? saisieCourse(article, true) : '') +
      '</div>'
    );
  }

  // ---- Sans liaison : les mêmes échanges, par fichiers ----

  function boutonRecevoirCourses() {
    return '<button type="button" class="bouton bouton-doux" data-action="courses-importer">Recevoir du PC</button>';
  }

  function blocFichiersCourses() {
    var n = Core.nbEtatsAEnvoyer(S.etatsCourses);
    return (
      '<section class="bloc">' +
      '<p class="explication">Ce téléphone n\'est pas relié au PC : tes coches passent par des fichiers, dans le ' +
      'dossier <strong>synchronisation cockpit</strong> de Google Drive.</p>' +
      '<button type="button" class="bouton bouton-fort" data-action="courses-envoyer"' +
      (n === 0 || !S.courses.vivantes ? ' disabled' : '') + '>' +
      (n === 0 ? 'Rien à envoyer' : 'Envoyer au PC (' + pluriel(n, 'article') + ')') + '</button>' +
      boutonRecevoirCourses() +
      (S.dernierLotCourses
        ? '<button type="button" class="bouton bouton-doux" data-action="courses-retelecharger">' +
          'Retélécharger le dernier fichier</button>'
        : '') +
      '</section>'
    );
  }

  // Le fichier est fabriqué et téléchargé DANS le geste : plus tard, le navigateur ne l'autorise plus.
  function envoyerCoursesParFichier() {
    var lot = lotCoursesDuMoment();
    if (!telecharger(lot.nom, lot.json)) {
      signalerErreur("Le téléchargement n'a pas démarré. Réessaie : rien n'est perdu.");
      return;
    }
    marquerCoursesParties(Core.etatsPartis(S.etatsCourses));
    S.dernierLotCourses = lot;
    Store.ecrireMeta('courses_dernier_lot', lot).catch(function () {});
    S.depot = { genre: 'courses', nom: lot.nom, nb: lot.nb };
    render();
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
        Store.enregistrerReferentiel('courses', texte)
          .then(charger)
          .then(function () {
            signalerSucces('Reçu du PC : fichier écrit le ' + Core.horodatageFr(resultat.genere_le) + '.');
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

  /**
   * Au premier passage depuis la version d'avant (v35) : ses coches, ses « pris » et ses « Tout décocher »
   * deviennent des gestes datés. Les anciennes clés restent en place, sans plus servir.
   */
  function reprendreCoursesAvant() {
    var cles = {
      coches: {}, envoyees: {}, remise: null, pris: null, liste_tel: null, dernier_lot: null, volet_force: null,
    };
    return Promise.all(Object.keys(cles).map(function (c) {
      return Store.lireMeta('courses_' + c, cles[c]).then(function (v) { cles[c] = v || cles[c]; });
    })).then(function () {
      var liste = cles.liste_tel || S.courses.ephemere;
      var deCetteListe = function (m) { return (liste && m && m.pour === liste.uuid && m.articles) || {}; };
      var parti = null;
      try {
        parti = new Date(JSON.parse(cles.dernier_lot.json).genere_le.replace(' ', 'T')).toISOString();
      } catch (e) { parti = null; }
      S.etatsCourses = Core.etatsDepuisAvant(S.courses.articles, {
        coches: cles.coches, envoyees: cles.envoyees, envoyees_le: parti,
        remise: !!cles.remise, remise_le: cles.remise && (cles.remise.lots || []).length > 0 ? parti : null,
        pris: deCetteListe(cles.pris),
      });
      S.passesCourses = deCetteListe(cles.volet_force);
      return Store.ecrireMeta('courses_etats', S.etatsCourses).then(garderPasses);
    });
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

  // Range le texte là où l'écran courant l'attend, et l'y relit (`valeurRiche`). Ce sont les
  // SEULS endroits qui connaissent la différence entre les champs.
  function valeurRiche(champ) {
    return champ.dataset.cible === 'texte' ? S.texte
      : champ.dataset.cible === 'page' ? Core.separerIdee(S.texte).page : S.fiche.description;
  }

  function rangerTexteRiche(champ, texte) {
    arreterDictee();
    if (champ.dataset.cible === 'texte') {
      S.texte = texte;
      garderBientot();
    } else if (champ.dataset.cible === 'page') {
      S.texte = Core.joindreIdee(Core.separerIdee(S.texte).titre, texte);
      garderBientot();
    } else {
      S.fiche.description = texte;
      brouillonBientot();
    }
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
      // Repeindre a perdu le défilement du clavier : on ramène la ligne écrite sous les yeux.
      var porteur = b.noeud.nodeType === 1 ? b.noeud : b.noeud.parentElement;
      porteur.closest('li, p').scrollIntoView({ block: 'nearest' });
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

  // Un geste d'outil : on lit, on transforme, on repeint, on met l'état à jour. Dit s'il a eu lieu.
  function gesteRiche(transformer) {
    var courant = etatRiche();
    if (!courant) return false;
    var suite = transformer(courant);
    if (!suite) return false;
    rangerTexteRiche(champRiche(), Core.ecrireModeleRiche(suite.lignes));
    peindreRiche(
      suite.lignes,
      Core.bornerRiche(suite.lignes, suite.debut),
      Core.bornerRiche(suite.lignes, suite.fin)
    );
    return true;
  }

  // Retour arrière (-1) ou Suppr (1), quand il touche aux lignes. Dit s'il s'en est chargé.
  function effacerLignes(sens) {
    return gesteRiche(function (c) { return Core.effacerRiche(c.lignes, c.debut, c.fin, sens); });
  }

  // Ce qu'une copie emporte : le texte AVEC ses puces, que le moteur oublie (elles sont dessinées, pas
  // écrites). `null` = une seule ligne, ou pas de puce : la copie ordinaire suffit.
  function copieRiche() {
    var champ = champRiche();
    if (!champ || !champ.contains(window.getSelection().anchorNode)) return null;
    var c = etatRiche();
    return Core.copierPucesRiches(c.lignes, c.debut, c.fin);
  }

  // « - » ou « * » puis une espace fait une puce.
  function puceAuTiret() {
    return gesteRiche(function (c) { return Core.puceTapeeRiche(c.lignes, c.debut, c.fin); });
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
    if (!riche) return;
    var lu = Core.ecrireModeleRiche(lireRiche(riche, null).lignes);
    // ⚠️ Comparé au même texte passé par le même champ : la relecture arrondit une espace ou une
    // puce, et la seule ouverture d'une note l'aurait datée de maintenant, devant celle du PC.
    var temoin = document.createElement('div');
    temoin.innerHTML = Core.htmlTexteRiche(valeurRiche(riche));
    if (lu !== Core.ecrireModeleRiche(lireRiche(temoin, null).lignes)) rangerTexteRiche(riche, lu);
  }

  // ---- Le chemin, et « précédent » (25-12-2026) -----------------------------------
  //
  // `chemin` : les endroits d'où l'on vient, le plus ancien d'abord. Chaque pas en avant y range l'endroit
  // qu'on quitte (`avancer`) ; « précédent » le rend tel quel, position comprise (`revenirA`). À ne pas défaire :
  //  - l'historique du navigateur a une entrée par pas, numérotée. Il suit le chemin, jamais l'inverse, et
  //    `accorder` est le seul à y toucher ;
  //  - ⚠️ une entrée ne s'ajoute qu'après un appui. Au bouton « précédent » du téléphone, Chrome saute celles
  //    qu'une page ajoute d'elle-même : deux retours de suite quittaient l'application. Pour rester où l'on
  //    est après un retour (texte pas gardé, question posée), on repart en AVANT, sans rien ajouter ;
  //  - la position est à nous (`scrollRestoration`) : le navigateur remettrait la sienne par-dessus.
  var chemin = [];
  // Où en est l'historique, jusqu'où il a des entrées, où il est en train d'aller.
  var histo = 0;
  var plafond = 0;
  var voyage = null;
  var minuteurVoyage = null;
  // Un appui depuis le dernier retour ?
  var appui = false;
  // Une note est en train de se garder pour se fermer ; les retours reçus pendant ce temps.
  var fermeture = false;
  var retours = 0;

  function estDessus() {
    return S.ecran === 'note' || S.ecran === 'echanges' || S.ecran === 'liaison';
  }

  function questionPosee() {
    return !!(S.confirmation || S.calendrier || S.depot);
  }

  // Une page laissée ouverte par une version d'avant n'avait qu'une entrée, sans numéro.
  function rangHistorique() {
    var etat = history.state || {};
    return etat.rang || (etat.dessus ? 1 : 0);
  }

  // Autant d'entrées que de pas ; une question posée en est un. Ce qui manque attend un appui.
  function accorder() {
    if (voyage !== null || fermeture) return;
    var voulu = chemin.length + (questionPosee() ? 1 : 0);
    if (histo < voulu && appui) {
      while (histo < voulu) {
        histo += 1;
        history.pushState({ rang: histo }, '');
      }
      plafond = histo;
      return;
    }
    var but = Math.min(voulu, plafond);
    if (but === histo) return;
    voyage = but;
    history.go(but - histo);
    // Le navigateur n'a pas bougé : on repart de là où il est.
    minuteurVoyage = setTimeout(function () {
      voyage = null;
      histo = plafond = rangHistorique();
    }, 1500);
  }

  // Une fois le geste fini : fermer deux fenêtres recule de deux entrées d'un coup.
  var accordPrevu = false;
  function accorderBientot() {
    if (accordPrevu) return;
    accordPrevu = true;
    Promise.resolve().then(function () {
      accordPrevu = false;
      accorder();
    });
  }

  function surRetour() {
    var rang = rangHistorique();
    // Ce que le téléphone a reculé, en plus de ce qu'on avait demandé.
    retours += Math.max(0, (voyage === null ? histo : voyage) - rang);
    clearTimeout(minuteurVoyage);
    voyage = null;
    histo = rang;
    plafond = Math.max(plafond, rang);
    appui = false;
    suivreRetours();
  }

  function suivreRetours() {
    while (retours > 0 && !fermeture) {
      retours -= 1;
      reculer();
    }
    accorderBientot();
  }

  // La version d'une carte : changée, elle a pu changer de place dans sa liste.
  function versionDe(cle) {
    var n = dansLaListe('notes', cle) || dansLaListe('idees', cle) || dansLaListe('tickets', cle);
    return n ? n.modifie_le : undefined;
  }

  // Les cartes et les lignes à l'écran, et à quelle hauteur : celle qu'on touche d'abord, puis ses voisines.
  function reperes(touche) {
    var carte = touche && touche.closest('[data-repere]');
    var vus = [].filter.call(racine().querySelectorAll('[data-repere]'), function (e) {
      var place = e.getBoundingClientRect();
      return place.bottom > 0 && place.top < window.innerHeight;
    });
    var rang = Math.max(0, vus.indexOf(carte));
    return vus.map(function (e, i) {
      return { cle: e.dataset.repere, haut: e.getBoundingClientRect().top, version: versionDe(e.dataset.repere), loin: Math.abs(i - rang) };
    }).sort(function (a, b) { return a.loin - b.loin; });
  }

  // Tout ce qu'il faut pour revenir ici. `touche` : ce sur quoi on appuie pour en partir.
  function endroit(touche) {
    var carte = touche && touche.closest('[data-repere]');
    return {
      ecran: S.ecran, feuille: S.feuille, vue: Object.assign({}, S.vues[S.ecran]),
      reste: S.ecran === 'tickets' ? { backlogProjet: S.backlogProjet }
        : S.ecran === 'courses' ? { vueCourses: S.vueCourses, rechercheCourses: S.rechercheCourses, saisieCourses: S.saisieCourses } : {},
      haut: window.scrollY, reperes: reperes(touche), marque: carte ? carte.dataset.repere : null,
    };
  }

  // Un endroit où l'on n'est pas encore allé.
  function endroitNeuf(ecran, vue, plus) {
    return Object.assign({ ecran: ecran, feuille: null, vue: vue || {}, reste: {}, haut: 0, reperes: [], marque: null }, plus);
  }

  // Un pas en avant : à appeler AVANT de changer d'écran.
  function avancer(touche) {
    chemin.push(endroit(touche));
    accorderBientot();
  }

  function revenirA(rang) {
    var la = chemin[rang];
    chemin.length = rang;
    poser(la);
  }

  function poser(e) {
    // Fermés de n'importe quelle façon, les liens se gardent.
    if (S.feuille && S.feuille.quoi === 'liens' && S.feuille !== e.feuille) rangerLiens();
    if (TITRES[S.ecran] && S.ecran !== e.ecran) S.laisse[S.ecran] = endroit();
    if (e.reste.backlogProjet && e.reste.backlogProjet !== S.backlogProjet) {
      Store.ecrireMeta('backlog_projet', e.reste.backlogProjet).catch(function () {});
    }
    S.ecran = e.ecran;
    S.feuille = e.feuille;
    if (S.vues[e.ecran]) Object.assign(S.vues[e.ecran], e.vue);
    Object.assign(S, e.reste);
    entourer(e.marque, e.centre ? 4000 : 2000);
    render();
    window.scrollTo(0, e.haut);
    var carte = racine().querySelector('.carte-tache-neuve');
    if (carte && e.centre) return carte.scrollIntoView({ block: 'center' });
    caler(e);
    if (carte && e.voir && !aLEcran(carte)) carte.scrollIntoView({ block: 'center' });
    // Les cartes d'une recherche n'ont leur vraie hauteur qu'une fois dessinées.
    if (racine().querySelector('.groupe-cherche')) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { if (S.ecran === e.ecran) caler(e); });
      });
    }
  }

  // Remet à sa hauteur la carte touchée. Corrigée, elle a pu partir en tête de liste : c'est alors sa voisine
  // qui sert de repère, et l'écran ne bouge pas.
  function caler(e) {
    var cartes = [].slice.call(racine().querySelectorAll('[data-repere]'));
    e.reperes.some(function (r) {
      if (versionDe(r.cle) !== r.version) return false;
      // Le même ticket peut se montrer deux fois : à sa date, et dans les rappels.
      var ecarts = cartes.filter(function (c) { return c.dataset.repere === r.cle; })
        .map(function (c) { return c.getBoundingClientRect().top - r.haut; })
        .sort(function (a, b) { return Math.abs(a) - Math.abs(b); });
      if (ecarts.length > 0 && Math.abs(ecarts[0]) >= 1) window.scrollBy(0, ecarts[0]);
      return ecarts.length > 0;
    });
  }

  function aLEcran(carte) {
    var place = carte.getBoundingClientRect();
    var bas = racine().querySelector('.onglets');
    return place.top >= 0 && place.bottom <= (bas ? bas.getBoundingClientRect().top : window.innerHeight);
  }

  // Ce qu'on entoure, le temps de le retrouver des yeux.
  var minuteurMarque = null;
  function entourer(cle, duree) {
    clearTimeout(minuteurMarque);
    S.marque = cle;
    if (!cle) return;
    minuteurMarque = setTimeout(function () {
      S.marque = null;
      racine().querySelectorAll('.carte-tache-neuve').forEach(function (carte) { carte.classList.remove('carte-tache-neuve'); });
    }, duree);
  }

  function poserDessus(ecran, touche) {
    // Une note qui en remplace une autre n'est pas un pas de plus.
    if (S.ecran !== 'note') avancer(touche);
    S.ecran = ecran;
    render();
    window.scrollTo(0, 0);
  }

  // Un onglet n'est qu'une fois dans le chemin : y revenir ramène là où on l'avait laissé, et le chemin
  // reprend de là. Sans quoi passer de l'un à l'autre l'allongerait sans fin.
  function allerOnglet(cible) {
    for (var rang = chemin.length - 1; rang >= 0; rang--) {
      if (chemin[rang].ecran === cible) return revenirA(rang);
    }
    avancer();
    poser(S.laisse[cible] || endroitNeuf(cible));
  }

  // Le « ← » d'une liste, et un second appui sur son onglet. Arrivé droit sur la liste, sans passer par le
  // sommaire, celui-ci s'ouvre à sa place.
  function auSommaire() {
    var vue = S.vues[S.ecran];
    if (listeOuverte() || (S.ecran in PLACES && vue.recherche.trim() !== '')) {
      var rang = chemin.length;
      while (rang > 0 && chemin[rang - 1].ecran === S.ecran) {
        rang -= 1;
        if (chemin[rang].vue.choix === null && chemin[rang].vue.recherche.trim() === '') return revenirA(rang);
      }
      chemin.length = rang;
      vue.choix = null;
      vue.recherche = '';
    }
    render();
    window.scrollTo(0, 0);
  }

  // Une recherche qui commence est un pas : « précédent » la referme. Effacée à la main, elle n'en est plus un.
  function suivreRecherche(avant, apres) {
    var dessous = chemin[chemin.length - 1];
    if (avant.trim() === '' && apres.trim() !== '') {
      avancer();
      chemin[chemin.length - 1].cherche = true;
    } else if (avant.trim() !== '' && apres.trim() === '' && dessous && dessous.cherche && dessous.ecran === S.ecran) {
      chemin.pop();
      accorderBientot();
    }
  }

  // « Précédent » : défait le dernier pas.
  function reculer() {
    if (fermeture) return;
    if (questionPosee()) {
      S.confirmation = S.calendrier = S.depot = S.lotPret = null;
      render();
    } else if (S.ecran === 'note' && !S.feuille) {
      if (S.genre === 'note') fermerNote();
      else fermerFiche();
    } else if (chemin.length > 0) {
      revenirA(chemin.length - 1);
    }
  }

  // ---- La note ouverte (23-12-2026) ----------------------------------------------
  //
  // Pas de bouton « Enregistrer ». À ne pas défaire :
  //  - le texte se garde à chaque pause de frappe, à la fermeture et quand l'appli passe
  //    derrière ; une page restée vide n'entre jamais au stockage ;
  //  - les écritures se suivent dans l'ordre (`fileNote`) ;
  //  - une note ne se ferme pas tant que son texte n'est pas au stockage.
  var PAUSE = 400;
  var CALME_ENVOI = 10000;
  var fileNote = Promise.resolve(true);
  var minuteurNote = null;
  var minuteurEnvoi = null;
  var derniereFrappe = 0;
  // Une dictée ou une frappe sans pause se garde quand même toutes les quelques secondes.
  var PLAFOND = 3000;
  var attendDepuis = 0;
  // Écritures parties et pas finies. Tant qu'il y en a une, ce qu'on vient de relire au
  // stockage date d'avant : le montrer effacerait les derniers mots.
  var ecritures = 0;

  // `neuf` : il vient de naître d'une note. Sans `note`, une page blanche, neuve elle aussi. `sorte` : ce que
  // c'est, quand l'écran ne le dit pas (« Aujourd'hui » mélange tout). `touche` : la carte qu'on vient de toucher.
  function ouvrirNote(note, neuf, sorte, touche) {
    if (!estDessus()) S.sorte = sorte || (S.vues[S.ecran] && S.ecran !== 'jour' ? S.ecran : 'notes');
    var vue = S.vues[S.sorte];
    // Au retour, elle doit se voir : pas sous « Archivées ».
    if (!note) vue.rangees = false;
    var idee = S.sorte === 'idees';
    var ticket = S.sorte === 'tickets';
    // Une page blanche naît dans le projet qu'on regarde. Une idée ou un ticket, dans la ligne ouverte.
    var projet = ticket ? projetMontre('tickets')
      : idee ? projetConnu((projetMontre('idees') || {}).cle) || projetDesIdees() : projetConnu(vue.montre);
    var choix = vue.recherche.trim() ? null : vue.choix;
    S.edition = note ? note.uuid : Core.uuid();
    S.texte = S.garde = S.plusLong = !note ? '' : titree() ? Core.texteIdee(note.texte) : note.texte;
    S.cible = note ? note.cible || null : projet ? projet.cle : null;
    S.cibleNom = note ? note.cible_nom || '' : projet ? projet.nom : '';
    var siennes = idee ? categoriesDuProjet(S.cible) : [];
    var categorie = !idee ? null : note ? categorieDe(note)
      : Core.colonneDesignee(siennes, S.cible, choix) || Core.categorieAccueil(siennes);
    S.categorie = categorie && categorie.uuid;
    S.naissance = {
      date: Core.dateISO(), cree_le: titree() ? new Date().toISOString() : Core.horodatage(),
      epinglee: false, cible: S.cible, cible_nom: S.cibleNom,
    };
    if (idee) Object.assign(S.naissance, placeCategorie(categorie));
    if (ticket && !note) Object.assign(S.naissance, reglagesNeufs(Core.colonneDuNeuf(S.colonnes, S.cible, choix)));
    if (ticket) S.reglages = reglagesDe(note || S.naissance);
    S.etatOuvert = note ? note.etat : 'active';
    S.ouvertLe = note ? note.modifie_le : null;
    S.neuf = !note || neuf === true;
    S.genre = 'note';
    derniereFrappe = 0;
    // L'échec d'une note d'avant ne dit rien de celle-ci.
    fileNote = fileNote.then(function () { return true; });
    // Un ticket ou une idée qui attend sa place s'ouvre sur sa fiche.
    if (Core.noteTypee(note) && note.etat === 'active') {
      ouvrirFiche(note.genre, Core.ficheDepuisCharge(note.genre, note.charge));
    } else {
      poserDessus('note', touche);
      // Refermée, une page blanche devenue une note se montre.
      if (!note) Object.assign(chemin[sousLaNote()], { marque: S.edition, centre: true });
    }
  }

  // L'endroit où une note se referme.
  function sousLaNote() {
    var rang = chemin.length - 1;
    while (rang > 0 && chemin[rang].ecran === 'note') rang -= 1;
    return rang;
  }

  function reglagesNeufs(colonne) {
    return {
      colonne: colonne && colonne.uuid, date_nature: null, date_valeur: null, rappel: false, prioritaire: false,
      liens: [], partages: [], ordre: null,
    };
  }

  function projetConnu(cle) {
    return S.projets.filter(function (p) { return p.cle === cle; })[0] || null;
  }

  // Le projet d'une idée qui n'en a pas encore.
  function projetDesIdees() {
    return projetConnu(S.projetIdees) || S.projets[0] || null;
  }

  function poserEtatNote(texte) {
    var place = document.getElementById('etat-note');
    if (place) place.textContent = texte;
  }

  function garderBientot() {
    derniereFrappe = Date.now();
    if (S.texte.length > S.plusLong.length) S.plusLong = S.texte;
    if (minuteurNote) clearTimeout(minuteurNote);
    if (!attendDepuis) attendDepuis = derniereFrappe;
    minuteurNote = setTimeout(garderNote, derniereFrappe - attendDepuis > PLAFOND ? 0 : PAUSE);
    if (minuteurEnvoi) clearTimeout(minuteurEnvoi);
    minuteurEnvoi = setTimeout(echanger, CALME_ENVOI + 100);
  }

  // Rend `true` quand tout ce qui est tapé est au stockage.
  function garderNote() {
    if (minuteurNote) clearTimeout(minuteurNote);
    minuteurNote = null;
    attendDepuis = 0;
    if (S.ecran !== 'note' || S.genre !== 'note' || S.texte === S.garde || Core.noteVide(S.texte)) return fileNote;
    var uuid = S.edition;
    var texte = S.texte;
    var naissance = S.naissance;
    var sorte = S.sorte;
    var champs = { texte: texte };
    if (sorte === 'tickets') champs.ouvert_le = S.ouvertLe;
    S.garde = texte;
    Store.demanderPersistance();
    ecritures += 1;
    fileNote = fileNote
      .then(function () { return Store.ecrireNote(uuid, champs, naissance, sorte); })
      .then(function (note) {
        ecritures -= 1;
        retenir(note, sorte);
        if (S.edition === uuid && S.texte === texte) poserEtatNote('Enregistrée');
        redaterOuverte(note);
        return true;
      }, function (e) {
        ecritures -= 1;
        if (S.edition === uuid && S.garde === texte) S.garde = null;
        poserEtatNote('Pas enregistrée');
        signalerErreur('Pas enregistré : ' + String((e && e.message) || e));
        return false;
      });
    return fileNote;
  }

  function redaterOuverte(note) {
    var dates = document.getElementById('dates-note');
    if (dates && S.edition === note.uuid) dates.innerHTML = datesNote(note);
  }

  function retenir(note, sorte) {
    S[sorte] = S[sorte].filter(function (n) { return n.uuid !== note.uuid; }).concat(note);
  }

  function relireNotes() {
    return Promise.all(SORTES.map(function (sorte) {
      return Store.listerNotes(sorte).then(function (liste) { S[sorte] = liste; }, function (e) {
        // Une base à part illisible n'empêche jamais de lire et d'envoyer les notes.
        if (sorte === 'notes') throw e;
      });
    }));
  }

  // Un geste sur la note : après la frappe en attente, et tout de suite au stockage.
  function gesteNote(champs) {
    var uuid = S.edition;
    var naissance = S.naissance;
    var sorte = S.sorte;
    // La version qu'on avait sous les yeux : au PC, un lien retiré exprès n'est pas un lien perdu.
    if (sorte === 'tickets') champs = Object.assign({ ouvert_le: S.ouvertLe }, champs);
    ecritures += 1;
    return garderNote().then(function (garde) {
      if (!garde) throw new Error('le texte n\'a pas pu l\'être non plus');
      return Store.ecrireNote(uuid, champs, naissance, sorte);
    }).then(function (note) {
      ecritures -= 1;
      retenir(note, sorte);
      redaterOuverte(note);
    }, function (e) {
      ecritures -= 1;
      throw e;
    });
  }

  function epinglerNote() {
    var n = noteDe(S.edition);
    var epinglee = !(n ? n.epinglee : S.naissance.epinglee);
    S.naissance.epinglee = epinglee;
    var bouton = racine().querySelector('[data-action="note-epingler"]');
    if (bouton) {
      bouton.textContent = epinglee ? 'Épinglée' : 'Épingler';
      bouton.setAttribute('aria-pressed', String(epinglee));
    }
    if (n) gesteNote({ epinglee: epinglee }).catch(signalerSouci);
  }

  // Dans son nouveau projet : « Fait » s'il l'était, sinon la première colonne. Un rendez-vous à venir n'en
  // a pas. Il n'est plus partagé avec le projet où il arrive.
  function placeAilleurs(fait) {
    var fin = Core.rangeesColonnes(S.colonnes, S.cible).fait;
    var c = fait && fin ? fin : S.reglages.date_nature === 'rdv' ? null : Core.premiereColonne(S.colonnes, S.cible);
    var champs = {
      colonne: c && c.uuid, ordre: null,
      partages: (S.reglages.partages || []).filter(function (cle) { return cle !== S.cible; }),
    };
    Object.assign(S.reglages, champs);
    return champs;
  }

  function changerProjet(cle) {
    var projet = S.projets.filter(function (p) { return p.cle === cle; })[0];
    var fait = S.sorte === 'tickets' && estFait();
    if (cle !== S.cible) {
      // Colonne et catégorie appartiennent au projet : en changer les remet à choisir.
      S.fiche.colonne_id = S.fiche.categorie_id = null;
      S.fiche.colonne_libelle = S.fiche.categorie_libelle = '';
    }
    S.cible = projet ? cle : null;
    S.cibleNom = projet ? projet.nom : '';
    var champs = { cible: S.cible, cible_nom: S.cibleNom };
    if (S.sorte === 'idees') {
      var accueil = Core.categorieAccueil(categoriesDuProjet(S.cible));
      S.categorie = accueil && accueil.uuid;
      Object.assign(champs, placeCategorie(accueil));
    }
    if (S.sorte === 'tickets') Object.assign(champs, placeAilleurs(fait));
    placer(champs);
    render();
  }

  function changerCategorie(categorie) {
    S.categorie = categorie.uuid;
    placer(placeCategorie(categorie));
  }

  function placer(champs) {
    Object.assign(S.naissance, champs);
    // `S.garde` : elle existe déjà, ou sa création est en route.
    if (S.genre === 'note' && (noteDe(S.edition) || S.garde)) gesteNote(champs).catch(signalerSouci);
  }

  function signalerSouci(e) {
    signalerErreur('Pas enregistré : ' + String((e && e.message) || e));
  }

  // Une note supprimée, archivée ou ressortie se referme, avec le geste inverse à portée.
  var DITS = {
    notes: { corbeille: 'Note supprimée.', archivee: 'Note archivée.', active: 'Note remise dans les notes.' },
    idees: { corbeille: 'Idée supprimée.', archivee: 'Idée mise de côté.', active: 'Idée remise dans les idées.' },
    tickets: { corbeille: 'Ticket mis à la corbeille.', active: 'Ticket remis dans le Backlog.' },
  };

  function changerEtat(etat, dit) {
    arreterDictee();
    if (S.genre !== 'note' && ficheChangee()) {
      demanderAbandon(function () {
        S.ficheDepart = JSON.stringify(S.fiche);
        changerEtat(etat, dit).catch(signalerSouci);
      }, 'Ce que tu y as changé sera perdu.');
      return Promise.resolve();
    }
    var uuid = S.edition;
    var sorte = S.sorte;
    var note = noteDe(uuid);
    // Rien n'a encore été écrit : il n'y a rien à ranger.
    if (!note && Core.noteVide(S.texte)) return Promise.resolve(quitterNote());
    var avant = note ? note.etat : 'active';
    var champs = { etat: etat };
    if (Core.noteVide(S.texte)) champs.texte = S.plusLong;
    // Un ticket ressorti des archives existe déjà dans son projet : il redevient une note.
    if (etat === 'active' && Core.noteTypee(note)) {
      champs.genre = 'note';
      champs.charge = null;
    }
    return gesteNote(champs).then(function () {
      quitterNote();
      signaler(dit || DITS[sorte][etat], '', function () {
        var remis = { etat: avant };
        if (sorte !== 'tickets') Object.assign(remis, { genre: note ? note.genre : 'note', charge: note ? note.charge : null });
        Store.ecrireNote(uuid, remis, null, sorte).then(function (n) {
          retenir(n, sorte);
          repeindreListe();
          rafraichirEtat();
          echanger();
        }).catch(signalerSouci);
      });
    });
  }

  var VIDEES = { notes: 'Note vidée : supprimée.', idees: 'Idée vidée : supprimée.', tickets: 'Ticket vidé : mis à la corbeille.' };

  function fermerNote() {
    arreterDictee();
    lireSaisie();
    fermeture = true;
    var fin = Core.noteVide(S.texte)
      // Une création peut être encore en route : on l'attend pour savoir s'il y a une note.
      ? fileNote.then(function () { return changerEtat('corbeille', VIDEES[S.sorte]); })
      : garderNote().then(function (garde) {
        if (!garde) throw new Error('ton texte est toujours là, copie-le avant de fermer.');
        quitterNote(titree() && S.neuf ? noteDe(S.edition) : null);
      });
    fin.catch(function (e) {
      retours = 0;
      S.confirmation = {
        titre: 'Pas enregistré',
        texte: String((e && e.message) || e),
        libelle: 'Fermer quand même',
        action: quitterNote,
      };
      render();
    }).then(function () {
      fermeture = false;
      suivreRetours();
    });
  }

  // Une idée ou un ticket neuf se montre une fois fermé : dans la ligne d'où il vient si elle le contient, sinon
  // dans sa famille, toutes ses catégories dépliées. « Précédent » mène ensuite au sommaire, sur cette ligne.
  function montrerNeuf(n) {
    var sorte = S.sorte;
    var rang = sousLaNote();
    var dessous = chemin[rang];
    var cible = projetConnu(n.cible) || sorte === 'tickets' ? n.cible : SANS_PROJET.cle;
    var choix = dessous.ecran === sorte && dessous.vue.recherche.trim() === '' && projetMontre(sorte).cle === cible ? dessous.vue.choix : null;
    if (choix !== null && choix !== 'tout' && contient(sorte, cible, choix, n.uuid)) {
      Object.assign(dessous, { marque: n.uuid, centre: true });
      return revenirA(rang);
    }
    var c = sorte === 'tickets' ? Core.colonneDe(n, Core.indexColonnes(S.colonnes)) : categorieDe(n);
    // Terminé, dans « Fait » ; un rendez-vous n'a pas de colonne.
    var ligne = c && !c.terminale ? (c.famille && ligneDeFamille(sorte, cible, c.famille)) || 'c:' + c.uuid
      : ['fait', 'dates'].filter(function (cle) { return sorte === 'tickets' && contient(sorte, cible, cle, n.uuid); })[0] || 'tout';
    rang += 1;
    while (rang > 0 && chemin[rang - 1].ecran === sorte) rang -= 1;
    chemin.length = rang;
    var reste = sorte === 'tickets' ? { backlogProjet: cible } : {};
    var projet = sorte === 'tickets' ? {} : { projet: cible };
    chemin.push(endroitNeuf(sorte, Object.assign(vueVierge(), projet), { reste: reste, marque: ligne, centre: true }));
    poser(endroitNeuf(sorte, Object.assign(vueVierge(), projet, { choix: ligne }), { reste: reste, marque: n.uuid, centre: true }));
  }

  // Referme la note ou la fiche, et l'envoie. `neuf` : l'idée ou le ticket qu'on vient d'y créer.
  function quitterNote(neuf) {
    // Déjà refermée : deux gestes à la suite, ou le PC qui vient de la retirer.
    if (S.ecran !== 'note') return;
    if (minuteurEnvoi) clearTimeout(minuteurEnvoi);
    S.edition = null;
    S.genre = 'note';
    S.fiche = Core.ficheVierge();
    enregistrerBrouillon();
    if (neuf) montrerNeuf(neuf);
    else revenirA(sousLaNote());
    mettreAJourNotificationEnvoi();
    echanger();
  }

  // Une note devient une idée ou un ticket (`sorte`) : il naît, s'ouvre pour qu'on voie où il est rangé,
  // et la note part aux archives. Dans cet ordre : un échec en route laisse deux textes, jamais aucun.
  var conversion = false;
  function noteEn(sorte) {
    if (conversion) return;
    arreterDictee();
    lireSaisie();
    var depart = S.edition;
    var projet = projetConnu(S.cible) || (sorte === 'idees' ? projetDesIdees() : projetMontre('tickets'));
    var naissance = Object.assign({
      date: Core.dateISO(), cree_le: new Date().toISOString(), epinglee: false,
      cible: projet ? projet.cle : null, cible_nom: projet ? projet.nom : '',
    }, !projet ? {} : sorte === 'idees' ? placeCategorie(Core.categorieAccueil(categoriesDuProjet(projet.cle)))
      : reglagesNeufs(Core.premiereColonne(S.colonnes, projet.cle)));
    var neuve = Core.uuid();
    if (Core.noteVide(S.texte) && !noteDe(depart)) {
      // Une page encore blanche : c'est une idée ou un ticket qu'on voulait écrire.
      ouvrirDans(sorte, Object.assign({ uuid: neuve, texte: '', etat: 'active' }, naissance), true);
      S.naissance = naissance;
      document.getElementById('idee-titre').focus();
      return;
    }
    if (Core.noteVide(S.texte)) {
      signalerErreur(sorte === 'idees' ? 'Écris d\'abord ton idée.' : 'Écris d\'abord ce qu\'il y a à faire.');
      return;
    }
    conversion = true;
    garderNote().then(function (garde) {
      if (!garde) return null;
      var morceaux = Core.decouperNote(S.texte);
      var avant = noteDe(depart).etat;
      naissance.epinglee = noteDe(depart).epinglee === true;
      return Store.ecrireNote(neuve, { texte: Core.joindreIdee(morceaux.titre, morceaux.description) }, naissance, sorte)
        .then(function (objet) {
          retenir(objet, sorte);
          return Store.ecrireNote(depart, { etat: 'archivee' }, null, 'notes').then(function (note) {
            retenir(note, 'notes');
            // Partie voir ailleurs entre-temps : elle existe, elle ne s'ouvre pas d'elle-même.
            if (S.ecran === 'note' && S.edition === depart) ouvrirDans(sorte, objet, true);
            else repeindreListe();
            echanger();
            signaler((sorte === 'idees' ? 'Idée créée' : 'Ticket créé') + (objet.cible_nom ? ' dans ' + objet.cible_nom : '') + '.',
              '', function () { redevenirNote(sorte, neuve, depart, avant); });
          });
        });
    }).catch(signalerSouci).then(function () { conversion = false; });
  }

  function ouvrirDans(sorte, objet, neuf) {
    S.sorte = sorte;
    ouvrirNote(objet, neuf);
  }

  function redevenirNote(sorte, neuve, depart, avant) {
    arreterDictee();
    garderNote().then(function () {
      return Store.ecrireNote(depart, { etat: avant }, null, 'notes');
    }).then(function (note) {
      retenir(note, 'notes');
      return Store.ecrireNote(neuve, { etat: 'corbeille' }, null, sorte);
    }).then(function (objet) {
      retenir(objet, sorte);
      if (S.ecran === 'note' && S.edition === neuve) {
        S.sorte = 'notes';
        ouvrirNote(noteDe(depart));
      } else {
        repeindreListe();
      }
      rafraichirEtat();
      echanger();
    }).catch(signalerSouci);
  }

  // ---- Les catégories d'idées et les colonnes de tickets (24-12-2026) ----
  //
  // Une suppression ne réécrit aucune idée ni aucun ticket : ce qu'on supprime retient ce qui le
  // remplace, et chacun le suit (`Core.categorieDe`, `Core.colonneDe`). Seuls ceux qu'on envoie à la
  // corbeille changent d'état.

  function ouvrirFeuille(feuille, touche) {
    avancer(touche);
    S.feuille = feuille;
    render();
    // Une qui existe se lit d'abord : le clavier couvrirait la moitié de sa fenêtre.
    var champ = document.getElementById('categorie-nom');
    if (champ && !feuille.uuid && !feuille.ancienne) champ.focus();
  }

  // Toutes d'un coup, l'une sur l'autre comprises. `ligne` : celle du sommaire qui vient de changer.
  function fermerFeuilles(ligne) {
    if (!S.feuille) return montrerLigne(ligne);
    var rang = chemin.length - 1;
    while (rang > 0 && chemin[rang].feuille) rang -= 1;
    if (ligne) Object.assign(chemin[rang], { marque: ligne, voir: true });
    revenirA(rang);
  }

  function montrerLigne(ligne) {
    entourer(ligne || null, 2000);
    render();
  }

  // `pourOuvert` : l'idée ou le ticket ouvert la prend aussitôt.
  function nouvelleCategorie(sorte, cible, pourOuvert, touche) {
    var r = RANGS[sorte];
    if (rangsDuProjet(sorte, cible).length >= r.max) {
      signalerErreur('Un projet a ' + r.max + ' ' + r.nom + 's au plus.');
      if (pourOuvert) render();
      return;
    }
    var voisine = !pourOuvert ? null : sorte === 'colonnes' ? colonneOuverte() : categorieNommee(sorte, S.categorie);
    ouvrirFeuille({
      quoi: 'saisie', sorte: sorte, cible: cible, nom: '', couleur: 'sauge', famille: (voisine && voisine.famille) || '',
      pourOuvert: pourOuvert,
    }, touche);
  }

  // Le « ⋯ » d'une ligne du sommaire.
  function modifierLigne(cle, touche) {
    var la = rangementMontre();
    var nom = cle.slice(2);
    if (cle.charAt(0) === 'f') {
      ouvrirFeuille({
        quoi: 'famille', sorte: la.sorte, cible: la.cible, ancienne: nom, nom: nom, neuve: '',
        cochees: rangsDeFamille(la.sorte, la.cible, nom).map(function (c) { return c.uuid; }),
      }, touche);
      return;
    }
    var c = categorieNommee(la.sorte, nom);
    if (!c) return signalerErreur('Cette ' + RANGS[la.sorte].nom + ' n\'est plus là.');
    ouvrirFeuille({
      quoi: 'saisie', sorte: la.sorte, cible: c.cible, uuid: c.uuid, nom: c.libelle, couleur: c.couleur, famille: c.famille || '',
      confondue: !!c.famille && Core.confondue(rangsDeFamille(la.sorte, la.cible, c.famille), c.famille) ? c.famille : null,
    }, touche);
  }

  function ecrireCategorie(sorte, uuid, champs, naissance) {
    return Store.ecrireNote(uuid, champs, naissance, sorte).then(function (c) {
      retenir(c, sorte);
      S[sorte] = Core.trierCategories(S[sorte]);
      return c;
    });
  }

  // Une qui existe, ou celle qu'on vient de créer : l'idée ou le ticket ouvert la prend, ou sa ligne se montre.
  function prendreCategorie(c, f) {
    if (f.pourOuvert) (f.sorte === 'colonnes' ? changerColonne : changerCategorie)(c);
    fermerFeuilles('c:' + c.uuid);
    echanger();
  }

  var categorieEnCours = false;
  function validerCategorie() {
    var f = S.feuille;
    var saisie = etatSaisie(f);
    if (!saisie.possible || categorieEnCours) return;
    if (f.quoi === 'famille') return enregistrerFamille(f, saisie);
    if (saisie.existante) return prendreCategorie(saisie.existante, f);
    var avant = f.uuid ? categorieNommee(f.sorte, f.uuid) : null;
    if (f.uuid && !avant) return categorieDisparue(f.sorte);
    var champs = { libelle: saisie.nom, couleur: f.couleur, famille: saisie.famille };
    // ⚠️ Pas encore connue ici et pas choisie : ne rien en dire, un `null` effacerait celle du PC.
    if (avant && avant.famille === undefined && champs.famille === null) delete champs.famille;
    if (avant && Object.keys(champs).every(function (cle) { return avant[cle] === champs[cle]; })) return fermerFeuilles();
    categorieEnCours = true;
    Store.demanderPersistance();
    ecrireCategorie(f.sorte, f.uuid || Core.uuid(), champs,
      f.uuid ? null : { cible: f.cible, cree_le: new Date().toISOString() })
      .then(function (c) {
        if (!f.uuid) return prendreCategorie(c, f);
        fermerFeuilles('c:' + c.uuid);
        echanger();
      })
      .catch(signalerSouci)
      .then(function () { categorieEnCours = false; });
  }

  // Le PC l'a supprimée pendant que sa fenêtre était ouverte ici.
  function categorieDisparue(sorte) {
    fermerFeuilles();
    signalerErreur('Cette ' + RANGS[sorte].nom + ' n\'est plus là : elle a été supprimée sur le PC.');
  }

  // `vers` : l'identifiant de celle qui reçoit ce qu'elle porte, ou `null` pour la corbeille.
  function supprimerCategorie(sorte, c, vers) {
    var r = RANGS[sorte];
    if (categorieEnCours) return;
    if (!c) return categorieDisparue(sorte);
    var autres = rangsDuProjet(sorte, c.cible).filter(function (x) { return x.uuid !== c.uuid; });
    if (!autres.some(ordinaire)) return signalerErreur('Un projet garde toujours une ' + r.nom + '.');
    var recoit = autres.filter(function (x) { return x.uuid === vers; })[0] || r.autres(autres);
    var portees = activesDe(sorte, c);
    var jetees = vers === null ? portees : [];
    var suite = portees.length === 0 ? '' : portees.length === 1 ? ' Son ' + NOMS[r.contenu] + ' est '
      : ' Ses ' + nbDe(sorte, portees.length) + ' sont ';
    if (suite) suite += jetees.length > 0 ? 'à la corbeille.' : 'dans « ' + Core.nomColonne(recoit) + ' ».';
    categorieEnCours = true;
    ecrireCategorie(sorte, c.uuid, { etat: 'supprimee', vers: recoit.uuid })
      .then(function () { return changerEtats(r.contenu, jetees, 'active', 'corbeille'); })
      .then(function () {
        fermerFeuilles();
        signaler(majuscule(r.nom) + ' « ' + c.libelle + ' » supprimée.' + suite, '', function () {
          ecrireCategorie(sorte, c.uuid, { etat: 'active', vers: null })
            .then(function () { return changerEtats(r.contenu, jetees, 'corbeille', 'active'); })
            .then(function () {
              montrerLigne('c:' + c.uuid);
              echanger();
            }).catch(signalerSouci);
        });
        echanger();
      })
      .catch(signalerSouci)
      .then(function () { categorieEnCours = false; });
  }

  // Un à un : chacun est daté, et part au PC. Celui qu'on a changé entre-temps reste ainsi.
  function changerEtats(sorte, liste, de, vers) {
    return liste.reduce(function (suite, objet) {
      return suite.then(function () {
        var n = dansLaListe(sorte, objet.uuid);
        if (!n || n.etat !== de) return null;
        return Store.ecrireNote(n.uuid, { etat: vers }, null, sorte).then(function (ecrit) { retenir(ecrit, sorte); });
      });
    }, Promise.resolve());
  }

  // Une famille n'est qu'un nom porté par ses colonnes ou ses catégories : la changer les réécrit toutes.
  function rangsDeFamille(sorte, cible, nom) {
    return rangsDuProjet(sorte, cible).filter(function (c) { return ordinaire(c) && (c.famille || null) === nom; });
  }

  function ecrireFamille(sorte, rangs, nom) {
    return rangs.reduce(function (suite, c) {
      return suite.then(function () {
        return categorieNommee(sorte, c.uuid) ? ecrireCategorie(sorte, c.uuid, { famille: nom }) : null;
      });
    }, Promise.resolve());
  }

  function enregistrerFamille(f, saisie) {
    var arrivent = saisie.cochees.filter(function (c) { return c.famille !== saisie.nom; });
    if (arrivent.length + saisie.sorties.length === 0 && !saisie.neuve) return fermerFeuilles();
    categorieEnCours = true;
    Store.demanderPersistance();
    // Ce qui en sort d'abord : deux du même nom ne s'y croisent pas.
    ecrireFamille(f.sorte, saisie.sorties, null)
      .then(function () { return ecrireFamille(f.sorte, arrivent, saisie.nom); })
      .then(function () {
        return !saisie.neuve ? null : ecrireCategorie(f.sorte, Core.uuid(),
          { libelle: saisie.neuve, couleur: 'sauge', famille: saisie.nom }, { cible: f.cible, cree_le: new Date().toISOString() });
      })
      .then(function () {
        fermerFeuilles(ligneDeFamille(RANGS[f.sorte].contenu, f.cible, saisie.nom));
        if (!f.ancienne) signaler('Famille « ' + saisie.nom + ' » ' + (saisie.connue ? 'complétée.' : 'créée.'));
        echanger();
      })
      .catch(signalerSouci)
      .then(function () { categorieEnCours = false; });
  }

  // Ce qu'elle rangeait reste, sans famille.
  function supprimerFamille() {
    var f = S.feuille;
    if (categorieEnCours) return;
    var siennes = rangsDeFamille(f.sorte, f.cible, f.ancienne);
    categorieEnCours = true;
    ecrireFamille(f.sorte, siennes, null)
      .then(function () {
        fermerFeuilles(siennes[0] && 'c:' + siennes[0].uuid);
        signaler('Famille « ' + f.ancienne + ' » supprimée. Ses ' + RANGS[f.sorte].nom + 's restent.', '', function () {
          ecrireFamille(f.sorte, siennes, f.ancienne).then(function () {
            montrerLigne(ligneDeFamille(RANGS[f.sorte].contenu, f.cible, f.ancienne));
            echanger();
          }).catch(signalerSouci);
        });
        echanger();
      })
      .catch(signalerSouci)
      .then(function () { categorieEnCours = false; });
  }

  // ---- Les tickets (24-12-2026) : terminer, ranger, dater, marquer, lier ----

  function ouvrirListe(touche) {
    avancer(touche);
    S.vues[S.ecran].choix = touche.dataset.cle;
    render();
    window.scrollTo(0, 0);
  }

  function choisirProjet(sorte, cle) {
    if (sorte === 'idees') S.vues.idees.projet = cle;
    else {
      S.backlogProjet = cle;
      Store.ecrireMeta('backlog_projet', cle).catch(function () {});
    }
    repeindreListe();
  }

  // Un réglage du ticket ouvert : tout de suite au stockage, sauf sur une page encore blanche.
  function regler(champs) {
    Object.assign(S.reglages, champs);
    placer(champs);
    repeindreReglages();
  }

  // Changé de place, il arrive en bas de sa colonne. `ordre` : son ancienne place, pour l'y remettre.
  function changerColonne(c) {
    regler({ colonne: c.uuid, ordre: null });
  }

  // Terminé, il va dans « Fait », rendez-vous compris ; remis à faire, dans la première colonne.
  function placeFait(t, fait) {
    var c = fait ? Core.rangeesColonnes(S.colonnes, t.cible).fait : Core.premiereColonne(S.colonnes, t.cible);
    if (!c) throw new Error('les colonnes de ce projet ne sont pas encore arrivées du PC.');
    return { colonne: !fait && t.date_nature === 'rdv' ? null : c.uuid, ordre: null };
  }

  // L'un après l'autre : chaque geste part de l'état laissé par celui d'avant.
  var fileRonds = Promise.resolve();
  function basculerRond(uuid) {
    fileRonds = fileRonds.then(function () {
      var t = dansLaListe('tickets', uuid);
      if (!t) return null;
      var c = Core.colonneDe(t, Core.indexColonnes(S.colonnes));
      var fait = !(c && c.terminale);
      return ecrireTicket(uuid, placeFait(t, fait)).then(function () {
        marquerRond(uuid, fait);
        signaler(motFait(t, fait), '', function () {
          ecrireTicket(uuid, { colonne: t.colonne, ordre: t.ordre }).then(function () {
            repeindreListe();
            rafraichirEtat();
            echanger();
          }).catch(signalerSouci);
        }, true);
        // La carte ne quitte la liste qu'une fois le doigt levé : la suivante prendrait l'appui d'après.
        listeBientot();
        rafraichirEtat();
        echanger();
      });
    }).catch(signalerSouci);
  }

  function motFait(t, fait) {
    return !fait ? 'Ticket remis à faire.' : t.date_nature === 'rdv' ? 'Rendez-vous marqué fait.' : 'Ticket terminé.';
  }

  function marquerRond(uuid, fait) {
    racine().querySelectorAll('.tache-rond, .tache-faire').forEach(function (rond) {
      if (rond.dataset.uuid !== uuid) return;
      rond.setAttribute('aria-pressed', String(fait));
      if (rond.classList.contains('tache-faire')) rond.textContent = motRond(fait);
      rond.parentNode.classList.toggle('carte-tache-faite', fait);
    });
  }

  function ecrireTicket(uuid, champs) {
    return Store.ecrireNote(uuid, champs, null, 'tickets').then(function (t) {
      retenir(t, 'tickets');
      return t;
    });
  }

  // Le ticket ouvert. Terminé, il se referme ; remis à faire, il reste.
  function terminerOuvert() {
    arreterDictee();
    lireSaisie();
    if (Core.noteVide(S.texte)) return signalerErreur('Écris d\'abord ce qu\'il y a à faire.');
    var uuid = S.edition;
    var t = Object.assign({ cible: S.cible }, S.reglages);
    var fait = !estFait();
    Promise.resolve().then(function () { return gesteNote(placeFait(t, fait)); }).then(function () {
      if (!fait) {
        S.reglages = reglagesDe(dansLaListe('tickets', uuid));
        render();
        signaler(motFait(t, fait));
        return;
      }
      quitterNote();
      signaler(motFait(t, fait), '', function () {
        ecrireTicket(uuid, { colonne: t.colonne, ordre: t.ordre }).then(function () {
          repeindreListe();
          rafraichirEtat();
          echanger();
        }).catch(signalerSouci);
      });
    }).catch(signalerSouci);
  }

  function choisirDate() {
    lireSaisie();
    var r = S.reglages;
    var jour = (r.date_valeur || '').slice(0, 10);
    var base = Core.dateValide(jour) ? jour : Core.dateISO();
    ouvrirFeuille({
      quoi: 'date', nature: r.date_nature || 'echeance', jour: jour,
      heure: r.date_nature === 'rdv' ? r.date_valeur.slice(11, 16) : '',
      annee: Number(base.slice(0, 4)), mois: Number(base.slice(5, 7)) - 1,
    });
  }

  function dater(jour, heure) {
    regler(Core.daterTicket(S.reglages, jour, heure, estFait()));
    fermerFeuilles();
    if (heure) signaler('Rendez-vous posé. Pense à l\'ajouter aussi à ton agenda.');
  }

  // Les liens de la fenêtre, s'ils ont changé. Ajoutés à un ticket encore vide, ils lui donnent son titre.
  function rangerLiens() {
    var liens = Core.liensPropres(S.feuille.liens);
    if (JSON.stringify(liens) === S.feuille.depart) return Promise.resolve(true);
    S.feuille.depart = JSON.stringify(liens);
    if (liens.length > 0 && Core.noteVide(S.texte)) {
      S.texte = Core.joindreIdee(liens[0].libelle || liens[0].url, Core.separerIdee(S.texte).page);
    }
    regler({ liens: liens });
    return garderNote();
  }

  // ---- La fiche d'un ticket (ou d'une idée d'avant le 24-12-2026) ----

  function ouvrirFiche(genre, fiche) {
    S.genre = genre;
    S.fiche = fiche;
    S.ficheDepart = JSON.stringify(fiche);
    poserDessus('note');
  }

  function ficheDepuisNote(genre) {
    arreterDictee();
    lireSaisie();
    garderNote().then(function (garde) {
      if (!garde) return;
      var fiche = Core.ficheVierge();
      var morceaux = Core.decouperNote(S.texte);
      fiche.titre = morceaux.titre;
      fiche.description = morceaux.description;
      ouvrirFiche(genre, fiche);
    });
  }

  function ficheChangee() {
    lireSaisie();
    return JSON.stringify(S.fiche) !== S.ficheDepart;
  }

  function demanderAbandon(action, texte) {
    S.confirmation = { titre: 'Abandonner cette fiche ?', texte: texte, libelle: 'Abandonner', action: action };
    render();
  }

  // Quitter la fiche sans l'enregistrer : retour à la note d'où elle vient, ou à la liste.
  function fermerFiche() {
    var suite = function () {
      var note = noteDe(S.edition);
      if (Core.noteTypee(note) || (!note && Core.noteVide(S.texte))) {
        quitterNote();
        return;
      }
      S.genre = 'note';
      S.fiche = Core.ficheVierge();
      enregistrerBrouillon();
      // Relue au stockage : le projet choisi dans la fiche n'est pas le sien, et le PC a pu la
      // corriger entre-temps.
      if (note && S.texte === S.garde) ouvrirNote(note);
      else poserDessus('note');
    };
    if (ficheChangee()) demanderAbandon(suite, 'Ce que tu y as changé sera perdu. La note d\'origine reste.');
    else suite();
  }

  // Validation aux invariants du Cockpit, charge conforme au contrat, texte APLATI (D13).
  function enregistrerFiche() {
    lireSaisie();
    var ticket = S.genre === 'ticket';
    if (!S.cible) {
      signalerErreur('Choisis un projet : ' + (ticket ? 'un ticket' : 'une idée') + ' vise toujours un projet.');
      return;
    }
    var erreur = ticket ? Core.validerFicheTicket(S.fiche) : Core.validerFicheIdee(S.fiche);
    if (erreur) {
      signalerErreur(erreur);
      return;
    }
    Store.demanderPersistance();
    Store.ecrireNote(S.edition, {
      texte: Core.texteDe(S.fiche),
      genre: S.genre,
      charge: ticket ? Core.chargeTicket(S.fiche) : Core.chargeIdee(S.fiche),
      cible: S.cible,
      cible_nom: S.cibleNom,
      etat: 'active',
    }, S.naissance).then(function (note) {
      retenir(note, 'notes');
      quitterNote();
      signalerSucces((ticket ? 'Ticket enregistré' : 'Idée enregistrée') +
        (S.liaison ? ' — en route vers le PC.' : ' — à envoyer au PC.'));
    }).catch(signalerSouci);
  }

  // Un ticket ou une idée redevient une note libre : son texte aplati la remplit, avec ce qu'on
  // vient de changer dans la fiche.
  function ficheEnNote() {
    var champs = { genre: 'note', charge: null };
    var texte = ficheChangee() ? Core.texteDe(S.fiche) : '';
    if (!Core.noteVide(texte)) champs.texte = texte;
    Store.ecrireNote(S.edition, champs)
      .then(function (note) {
        retenir(note, 'notes');
        S.genre = 'note';
        S.fiche = Core.ficheVierge();
        enregistrerBrouillon();
        ouvrirNote(note);
      })
      .catch(signalerSouci);
  }

  var PARTIS = {
    notes: 'Cette note vient d\'être supprimée sur le PC.', idees: 'Cette idée vient d\'être retirée sur le PC.',
    tickets: 'Ce ticket vient d\'être retiré sur le PC.',
  };

  // Le PC a changé la note ouverte. Elle s'affiche, sauf si une frappe attend d'être gardée :
  // celle-ci est plus récente, c'est elle qui gagne.
  function suivreNoteOuverte() {
    if (S.ecran !== 'note' || S.genre !== 'note' || S.dictee || ecritures > 0) return;
    var note = noteDe(S.edition);
    lireSaisie();
    if (!note || S.texte !== S.garde) return;
    // Un ticket peut s'ouvrir depuis la corbeille : seul un changement d'état le referme.
    if (note.etat !== S.etatOuvert && note.etat !== 'active' && (note.etat !== 'archivee' || S.sorte === 'tickets')) {
      var dit = PARTIS[S.sorte];
      quitterNote();
      signaler(dit);
      return;
    }
    S.etatOuvert = note.etat;
    // Une idée écrite sans titre en a un au PC : ici, l'écran reste comme on l'a tapée.
    var texte = !titree() ? note.texte
      : Core.texteIdee(note.texte) === Core.texteIdee(S.texte) ? S.texte : Core.texteIdee(note.texte);
    var change = texte !== S.texte;
    if (change) S.ouvertLe = note.modifie_le;
    if (S.sorte === 'tickets') S.reglages = reglagesDe(note);
    S.texte = S.garde = S.plusLong = texte;
    S.cible = note.cible || null;
    S.cibleNom = note.cible_nom || '';
    S.categorie = S.sorte === 'idees' ? (categorieDe(note) || {}).uuid : null;
    if (!champActif() || Core.noteTypee(note)) render();
    else {
      if (change) repeindreTexte();
      if (S.sorte === 'tickets') repeindreReglages();
    }
  }

  // Clavier ouvert : les champs se repeignent seuls, curseur à sa place.
  function repeindreTexte() {
    var champ = champRiche();
    var titre = document.getElementById('idee-titre');
    if (titre) {
      var curseur = titre.selectionStart;
      titre.value = Core.separerIdee(S.texte).titre;
      if (document.activeElement === titre) titre.setSelectionRange(curseur, curseur);
    }
    var lignes = Core.lireModeleRiche(valeurRiche(champ));
    if (document.activeElement === champ) {
      var ou = etatRiche();
      peindreRiche(lignes, Core.bornerRiche(lignes, ou.debut), Core.bornerRiche(lignes, ou.fin));
    } else {
      poserRiche(champ);
    }
  }

  // Le texte dans le champ, sans toucher au curseur.
  function poserRiche(champ) {
    champ.innerHTML = Core.htmlTexteRiche(valeurRiche(champ));
    champ.classList.toggle('saisie-riche-vide', valeurRiche(champ) === '');
  }

  // ---- La dictée (23-12-2026) ----------------------------------------------------
  //
  // La reconnaissance est celle du navigateur : le son part chez Google, il faut du réseau.
  // L'application n'en reçoit que du texte. Le micro ne s'allume que sur un appui.

  function dicter() {
    if (S.dictee) {
      S.dictee.voulu = true;
      S.dictee.stop();
      return;
    }
    if (S.ecran !== 'note') ouvrirNote(null);
    lireSaisie();
    var Reconnaissance = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!Reconnaissance) {
      dicteeRatee('');
      return;
    }
    var enDeux = titree();
    var avant = enDeux ? Core.separerIdee(S.texte).page : S.texte;
    var entendu = false;
    var souci = '';
    var r = new Reconnaissance();
    r.lang = 'fr-FR';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = function (e) {
      if (S.dictee !== r) return;
      entendu = true;
      var dit = Core.ajouterDicte(avant, Core.texteDicte(e.results));
      S.texte = enDeux ? Core.joindreIdee(Core.separerIdee(S.texte).titre, dit) : dit;
      garderBientot();
      if (champRiche()) poserRiche(champRiche());
    };
    r.onerror = function (e) { souci = e.error || 'inconnu'; };
    r.onend = function () {
      if (S.dictee !== r) return;
      S.dictee = null;
      render();
      suivreNoteOuverte();
      if (!entendu && (souci || !r.voulu)) dicteeRatee(souci);
    };
    S.dictee = r;
    try {
      r.start();
      render();
    } catch (e) {
      S.dictee = null;
      dicteeRatee('');
    }
  }

  function dicteeRatee(souci) {
    signalerErreur(
      souci === 'no-speech' ? 'Je n\'ai rien entendu.'
        : souci === 'network' ? 'Dicter demande du réseau. Sinon, prends le micro de ton clavier.'
          : souci === 'not-allowed' ? 'Micro refusé. Autorise-le pour cette appli, ou prends celui de ton clavier.'
            : 'La dictée ne marche pas ici. Touche la page, puis le micro de ton clavier.');
  }

  // Coupe net : ce qui arriverait encore n'écraserait que ce qui se tape maintenant.
  function arreterDictee() {
    var r = S.dictee;
    if (!r) return;
    S.dictee = null;
    var temoin = racine().querySelector('.temoin-dictee');
    if (temoin) temoin.remove();
    try { r.abort(); } catch (e) { /* déjà finie */ }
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
            body: compterEnAttente() + ' à envoyer au PC.',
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

  // La permission se demande sur un GESTE : le bouton du bloc « Notifications ». Refusée, elle
  // n'est plus jamais redemandée (le navigateur s'en charge), et tout le reste marche sans elle.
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
  // affiché dans Échanges, pour qu'un défaut se lise sur le téléphone au lieu de se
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
    listerTout()
      .then(function (tout) {
        var parties = portee === 'tout' ? tout : aPartir(tout, Core.aEnvoyer);
        var dit = compter(parties);
        if (nbEnTout(parties) === 0) {
          signaler('Rien à envoyer.');
          return;
        }
        S.lotPret = Object.assign(lotDe(parties), { parties: parties, dit: dit });
        S.confirmation = {
          titre: portee === 'tout' ? 'Tout renvoyer ?' : 'Envoyer vers le PC ?',
          texte:
            portee === 'tout'
              ? 'Tout ce qui est sur ce téléphone (' + dit + ') repartira dans un ' +
                "seul fichier. C'est l'outil de réparation après une restauration de sauvegarde du " +
                'PC : il garde la version la plus récente de chacune, sans jamais créer de doublon.'
              : 'À déposer dans le dossier Google Drive, dans un seul fichier : ' + dit + '.',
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
  // envoyée si le fichier n'est pas parti** — sinon elle ne partirait plus toute seule.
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
    marquer(pret.parties)
      .then(charger)
      .then(function () {
        S.depot = { nom: pret.nom, nb: pret.nb, dit: pret.dit };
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
      // Sans liaison, rien ne porterait au PC une version d'ici que la sienne remplace.
      if ((resultat.genre === 'notes' || resultat.idees) && !S.liaison && nbEnAttente() > 0) {
        signalerErreur('Envoie d\'abord au PC ce qui attend ici, puis charge ce fichier.');
        return;
      }
      // Les notes n'ont pas de garde-fou d'ancienneté : chacune a son heure, et une plus
      // ancienne n'en remplace jamais une plus récente. Les idées non plus.
      if (resultat.genre === 'notes') {
        oublierEmpreinte('notes');
        poserNotes(resultat)
          .then(function () { signalerSucces('Notes du PC reçues.'); })
          .catch(signalerSouci);
        return;
      }
      var nom = resultat.genre === 'projets' ? 'Projets' : 'Backlogs';
      var actuel = resultat.genre === 'projets' ? S.projetsGenereLe : S.backlogsGenereLe;

      var appliquer = function () {
        oublierEmpreinte(resultat.genre);
        Store.enregistrerReferentiel(resultat.genre, texte)
          .then(function () { return poserRangement(resultat); })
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
  //  - une note marquée l'est avec la version ENVOYÉE : corrigée entre-temps, elle repart ;
  //  - on envoie AVANT de recevoir : la version qui perd est déjà au PC, qui la garde. Celle qui
  //    n'a pas pu partir est mise dans la boîte d'envoi avant d'être remplacée (`poserNotes`) ;
  //  - un échec ne montre jamais de fenêtre : il se lit dans l'en-tête et dans Échanges.

  // Mesuré le 23-12-2026 : Drive met 10 à 20 s à monter un fichier du PC, un passage à vide
  // 1,5 s. Plus court ne ferait que répéter la question.
  var INTERVALLE = 15000;
  var DELAI_MAX = 45000;
  var FICHIERS_PC = {
    notes: 'notes.json', projets: 'projets.json', backlogs: 'backlogs.json', courses: Core.NOM_FICHIER_PC,
  };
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
    echangeEnCours = coursesEnBoite()
      .then(viderBoite)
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

  function mettreDansLaBoite(nom, json, courses) {
    S.boite.push(courses ? { nom: nom, json: json, courses: true } : { nom: nom, json: json });
    return Store.ecrireMeta('boite_envoi', S.boite);
  }

  // La note qu'on est en train d'écrire attend dix secondes de calme, la fermeture, ou que
  // l'appli passe derrière : sinon chaque phrase ferait un fichier.
  function enPleineFrappe(uuid) {
    return uuid === S.edition && document.visibilityState === 'visible' && Date.now() - derniereFrappe < CALME_ENVOI;
  }

  function lotDe(p) {
    var maintenant = new Date();
    var uuid = Core.uuid();
    var quand = Core.horodatage(maintenant);
    return {
      nom: Core.lotFilename(uuid, maintenant),
      json: Core.lotJson(Core.buildLot(p.notes, uuid, quand, p.idees, p.categories, p.tickets, p.colonnes)),
      envoye_le: quand, nb: nbEnTout(p),
    };
  }

  // Un magasin à part en panne ne bloque pas l'envoi des notes.
  function listerTout() {
    return Promise.all(SORTES.map(function (sorte) {
      return Store.listerNotes(sorte).catch(function (e) {
        if (sorte === 'notes') throw e;
        return [];
      });
    })).then(function (listes) {
      return parSorte(function (sorte) { return listes[SORTES.indexOf(sorte)]; });
    });
  }

  // Ce qui part. Catégories et colonnes suivent les idées et les tickets qui les désignent.
  function aPartir(tout, garder) {
    var p = parSorte(function (sorte) { return tout[sorte].filter(garder); });
    p.categories = Core.categoriesDuLot(tout.categories, p.idees);
    p.colonnes = Core.categoriesDuLot(tout.colonnes, p.tickets);
    return p;
  }

  function marquer(parties) {
    return SORTES.reduce(function (suite, sorte) {
      return parties[sorte].length === 0 ? suite
        : suite.then(function () { return Store.marquerTransmises(parties[sorte], sorte); });
    }, Promise.resolve());
  }

  function envoyerNotes() {
    return listerTout().then(function (tout) {
      var pretes = aPartir(tout, function (n) { return Core.aEnvoyer(n) && !enPleineFrappe(n.uuid); });
      if (nbEnTout(pretes) === 0) return null;
      var lot = lotDe(pretes);
      return appelRelais(S.liaison, { action: 'deposer', nom: lot.nom, contenu: lot.json })
        .then(function () { return marquer(pretes); })
        .then(function () {
          S.dernierLot = lot;
          Store.enregistrerDernierLot(S.dernierLot).catch(function () {});
          return relireNotes();
        });
    });
  }

  function recevoir() {
    var demande = {};
    Object.keys(FICHIERS_PC).forEach(function (genre) {
      demande[FICHIERS_PC[genre]] =
        (S.recu[genre] ? S.recu[genre].empreinte : S.empreintes[genre]) || '';
    });
    return appelRelais(S.liaison, { action: 'lire', fichiers: demande })
      .catch(function (e) {
        if (!e.definitif) throw e;
        // Un relais qui ne connaîtrait pas « notes.json » rend encore les autres fichiers.
        delete demande[FICHIERS_PC.notes];
        return appelRelais(S.liaison, { action: 'lire', fichiers: demande });
      })
      .then(function (rep) {
        var illisible = null;
        var notes = null;
        var backlogs = null;
        Object.keys(FICHIERS_PC).forEach(function (genre) {
          var f = (rep.fichiers || {})[FICHIERS_PC[genre]];
          if (!f || f.etat !== 'nouveau') return;
          var lu = genre === 'courses' ? Core.parseCourses(f.contenu) : Core.parseReferentiel(f.contenu);
          if (!lu.ok) illisible = lu.erreur;
          else if (genre === 'notes') notes = { lu: lu, empreinte: f.empreinte };
          else S.recu[genre] = { texte: f.contenu, empreinte: f.empreinte };
          if (genre === 'backlogs' && lu.ok) backlogs = lu;
        });
        return chacune([
          notes && function () { return poserNotes(notes.lu, notes.empreinte); },
          backlogs && function () { return poserRangement(backlogs); },
          illisible && function () { throw erreurRelais(illisible); },
        ]);
      });
  }

  // Les notes du PC vont au stockage tout de suite, même en pleine frappe : la comparaison des
  // heures suffit à protéger ce qui s'écrit. Seul l'écran attend.
  function poserNotes(lu, empreinte) {
    return Store.listerNotes().then(function (ici) {
      return sauverAvant('notes', Core.perduesSansEnvoi(ici, Core.fusionnerNotes(ici, lu.notes, lu.corbeille)));
    }).then(function () {
      return Store.adopterNotes(lu.notes, lu.corbeille);
    }).then(function () {
      // Ce que le PC a dû ranger dans les notes (son projet n'est plus là) n'est plus une idée ni un
      // ticket ici.
      var rangees = lu.notes.concat(lu.corbeille).map(function (n) { return n && n.uuid; });
      return poserTour([
        function () { return poserIdees({ idees: [], corbeille: [], effacees: rangees }); },
        function () { return poserTickets({ tickets: [], archives: [], effaces: rangees }); },
      ]);
    }).then(function () {
      if (empreinte === undefined) return null;
      S.empreintes.notes = empreinte;
      return Store.ecrireMeta('empreintes', S.empreintes);
    });
  }

  // Les idées et les tickets voyagent dans `backlogs.json` : ils entrent tout de suite, comme les
  // notes. Le reste du fichier attend que l'écran soit libre. Ce qui range, d'abord.
  function poserRangement(lu) {
    return poserTour([
      lu.categories && function () { return Store.adopterCategories(lu.categories); },
      lu.idees && function () { return poserIdees(lu.idees); },
      lu.colonnes && function () { return Store.adopterColonnes(lu.colonnes); },
      lu.tickets && function () { return poserTickets(lu.tickets); },
    ]);
  }

  // Puis à l'écran, même si l'une a échoué.
  function poserTour(etapes) {
    return chacune(etapes.concat(function () {
      return relireNotes().then(function () {
        suivreNoteOuverte();
        listeBientot();
      });
    }));
  }

  // L'une après l'autre. Un stockage en panne ne retient pas les suivantes : son souci se dit à la fin.
  function chacune(etapes) {
    var souci = null;
    return etapes.filter(Boolean).reduce(function (suite, etape) {
      return suite.then(etape).catch(function (e) { souci = souci || e; });
    }, Promise.resolve()).then(function () { if (souci) throw souci; });
  }

  function poserIdees(recues) {
    return Store.listerNotes('idees').then(function (ici) {
      return sauverAvant('idees', Core.perduesIdees(ici, recues));
    }).then(function () { return Store.adopterIdees(recues); });
  }

  function poserTickets(recus) {
    return Store.listerNotes('tickets').then(function (ici) {
      return sauverAvant('tickets', Core.perduesTickets(ici, recus));
    }).then(function () { return Store.adopterTickets(recus); });
  }

  // Ce que le PC va remplacer sans l'avoir reçu part d'abord : c'est lui qui garde les versions
  // perdues.
  function sauverAvant(sorte, perdues) {
    if (perdues.length === 0) return null;
    var tout = parSorte(function (s) { return s === 'categories' || s === 'colonnes' ? S[s] : []; });
    tout[sorte] = perdues;
    var lot = lotDe(aPartir(tout, function () { return true; }));
    encoreUn = true;
    return mettreDansLaBoite(lot.nom, lot.json);
  }

  // La liste se met à jour dès que le doigt est levé : une carte ne se dérobe pas sous lui.
  function listeBientot() {
    if (!S.vues[S.ecran]) return;
    if (Date.now() - dernierGeste < 1200) setTimeout(listeBientot, 600);
    else repeindreListe();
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
    if (S.confirmation || S.depot || S.calendrier || S.feuille || S.dictee) return true;
    if (Date.now() - dernierGeste < 1200) return true;
    return champActif();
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
          .then(function () { return Store.enregistrerReferentiel(genre, recu[genre].texte); })
          .then(function () { S.empreintes[genre] = recu[genre].empreinte; });
      }, Promise.resolve())
      .then(function () { return Store.ecrireMeta('empreintes', S.empreintes); })
      .then(charger)
      .catch(function (e) { noterEchange(e); rafraichirEtat(); });
  }

  // L'état se réécrit sur place : le remplacer ferait perdre un appui en cours.
  function rafraichirEtat() {
    var etat = racine().querySelector('.etat-echanges');
    if (etat) {
      etat.className = classeEtat();
      etat.textContent = phraseEtat(nbEnAttente());
    }
    if (S.ecran === 'echanges' && !ecranOccupe()) render();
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
        quitterLiaison();
        Store.demanderPersistance();
        echangerMaintenant();
      })
      .catch(function (e) {
        S.echangeManuel = false;
        signalerErreur(String(e.message || e));
      });
  }

  // Faite ou oubliée : retour aux échanges, d'où l'on vient.
  function quitterLiaison() {
    if (S.ecran === 'liaison') revenirA(chemin.length - 1);
  }

  function oublierLiaison() {
    Store.ecrireMeta('liaison', null)
      .then(function () {
        S.liaison = null;
        quitterLiaison();
        signaler('Liaison oubliée : les échanges se font à nouveau par fichier.');
      })
      .catch(function (e) { signalerErreur(String(e.message || e)); });
  }

  // ---- Le brouillon d'une fiche -------------------------------------------------
  //
  // Une fiche ne s'enregistre qu'à la demande : à moitié remplie, elle est recopiée ici au fil
  // de la frappe et revient à l'ouverture. `null` quand il n'y a rien : c'est ce qui l'efface.
  var brouillonEcrit = 'null';
  var minuteurBrouillon = null;

  function enregistrerBrouillon() {
    if (minuteurBrouillon) {
      clearTimeout(minuteurBrouillon);
      minuteurBrouillon = null;
    }
    if (!S.pret) return;
    var ouverte = S.edition !== null && S.genre !== 'note' && JSON.stringify(S.fiche) !== S.ficheDepart;
    var json = JSON.stringify(ouverte
      ? { genre: S.genre, fiche: S.fiche, cible: S.cible, cibleNom: S.cibleNom, edition: S.edition, naissance: S.naissance }
      : null);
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
      if (!b) return null;
      brouillonEcrit = '';
      return texteAncienBrouillon(b).then(function () {
        if (b.genre !== 'ticket' && b.genre !== 'idee') return;
        var note = noteDe(b.edition);
        S.edition = b.edition || Core.uuid();
        S.texte = S.garde = S.plusLong = note ? note.texte : '';
        S.cible = b.cible;
        S.cibleNom = b.cibleNom || '';
        S.naissance = b.naissance || {
          date: b.date || Core.dateISO(), cree_le: Core.horodatage(), epinglee: false, cible: S.cible, cible_nom: S.cibleNom,
        };
        ouvrirFiche(b.genre, Object.assign(Core.ficheVierge(), b.fiche));
        // Elle porte déjà du travail : la quitter doit le demander.
        S.ficheDepart = '';
      });
    });
  }

  // Le brouillon de la version d'avant pouvait porter le texte d'une note pas encore
  // enregistrée : il devient une note, ou la correction de celle qui était ouverte.
  function texteAncienBrouillon(b) {
    var typee = b.genre === 'ticket' || b.genre === 'idee';
    var note = noteDe(b.edition);
    // Une fiche remplie, puis repassée sur « Note » sans rien y écrire : son texte la remplace.
    var deLaFiche = !typee && Core.noteVide(b.texte) && !!b.fiche;
    var texte = deLaFiche ? Core.texteDe(b.fiche) : b.texte;
    if (Core.noteVide(texte) || (typee && note && note.texte === texte)) return Promise.resolve();
    return Store.ecrireNote((!typee && !deLaFiche && b.edition) || Core.uuid(),
      { texte: texte, cible: b.cible || null, cible_nom: b.cibleNom || '' },
      { date: b.date || Core.dateISO(), cree_le: Core.horodatage() })
      .then(function (n) { retenir(n, 'notes'); })
      .then(function () { return Store.ecrireMeta('brouillon', typee ? Object.assign({}, b, { texte: '' }) : null); })
      .then(repeindreListe);
  }

  // ---- Chargement de l'état ---------------------------------------------------

  function charger() {
    return Promise.all([
      null,
      Store.lireReferentiel('projets'),
      Store.lireReferentiel('backlogs'),
      Store.lireDernierLot(),
      Store.lireReferentiel('courses'),
      Store.lireMeta('courses_etats', null),
      Store.lireMeta('courses_passes', {}),
      Store.lireMeta('courses_dernier_lot', null),
      Store.lireMeta('liaison', null),
      Store.lireMeta('echange', {}),
      Store.lireMeta('empreintes', {}),
      Store.lireMeta('boite_envoi', []),
      Store.lireMeta('backlog_projet', null),
    ]).then(function (r) {
      // Les notes en dernier : un geste fait pendant les autres lectures y est déjà.
      return relireNotes().then(function () { return r; });
    }).then(function (r) {
      // Relus une seule fois, à l'ouverture : ensuite, c'est l'état en mémoire qui est juste.
      if (!S.pret) {
        S.etatsCourses = r[5] || {};
        S.passesCourses = r[6] || {};
        S.liaison = r[8];
        S.echange = r[9] || {};
        S.empreintes = r[10] || {};
        S.boite = r[11] || [];
        S.backlogProjet = r[12];
      }
      if (r[3]) S.dernierLot = r[3];
      var projets = r[1] ? Core.parseReferentiel(r[1]) : null;
      if (projets && projets.ok) {
        S.projets = projets.projets;
        S.projetsGenereLe = projets.genere_le;
        S.projetIdees = projets.projet_idees;
      }
      var backlogs = r[2] ? Core.parseReferentiel(r[2]) : null;
      if (backlogs && backlogs.ok) {
        S.backlogs = backlogs.projets;
        S.backlogsGenereLe = backlogs.genere_le;
      }
      var courses = r[4] ? Core.parseCourses(r[4]) : null;
      if (courses && courses.ok) S.courses = courses;
      if (r[7]) S.dernierLotCourses = r[7];
      if (!S.courses) return null;
      // Ce que le fichier du PC montre désormais s'oublie ici.
      return r[5] === null ? reprendreCoursesAvant() : garderCourses().then(oublierPasses);
    }).then(function () {
      if (S.saisieCourses && !cochesCourses().some(function (a) { return a.uuid === S.saisieCourses; })) oublierPrecision();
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

    if (action === 'onglet') {
      // Un second appui sur « Backlog » ou « Idées » ramène au sommaire.
      if (S.ecran === el.dataset.cible) auSommaire();
      else allerOnglet(el.dataset.cible);
    } else if (action === 'retour') {
      if (listeOuverte()) auSommaire();
      else reculer();
    } else if (action === 'annuler') {
      var inverse = S.annuler;
      effacerMessage();
      if (inverse) inverse();
    } else if (action === 'note-nouvelle') {
      ouvrirNote(null);
      (document.getElementById('idee-titre') || champRiche()).focus();
    } else if (action === 'note-ouvrir') {
      var sorte = el.dataset.sorte || S.ecran;
      var ouverte = dansLaListe(sorte, el.dataset.uuid);
      if (ouverte) ouvrirNote(ouverte, false, sorte, el);
    } else if (action === 'chercher-partout') {
      // Les mots suivent ; l'onglet d'où l'on vient garde les siens.
      avancer();
      poser(endroitNeuf('jour', Object.assign(vueVierge(), { recherche: S.vues[S.ecran].recherche })));
    } else if (action === 'jour-sorte') {
      S.vues.jour.trouve = el.dataset.cle || null;
      repeindreListe();
      window.scrollTo(0, 0);
    } else if (action === 'note-dicter') {
      dicter();
    } else if (action === 'note-epingler') {
      epinglerNote();
    } else if (action === 'note-fiche') {
      ficheDepuisNote(el.dataset.genre);
    } else if (action === 'note-en') {
      noteEn(el.dataset.sorte);
    } else if (action === 'note-etat') {
      lireSaisie();
      changerEtat(el.dataset.etat).catch(signalerSouci);
    } else if (action === 'fiche-enregistrer') {
      enregistrerFiche();
    } else if (action === 'fiche-en-note') {
      ficheEnNote();
    } else if (action === 'notes-filtre') {
      S.vues[S.ecran][S.vues[S.ecran].recherche.trim() ? 'projetCherche' : 'projet'] = el.dataset.cle || null;
      repeindreListe();
    } else if (action === 'notes-archives') {
      S.vues[S.ecran].rangees = el.dataset.cle === 'archivee';
      repeindreListe();
    } else if (action === 'categorie-nouvelle') {
      var chez = rangementMontre();
      nouvelleCategorie(chez.sorte, chez.cible, false, el);
    } else if (action === 'ligne-modifier') {
      modifierLigne(el.dataset.cle, el);
    } else if (action === 'colonne-famille') {
      choisirFamille(el.dataset.cle);
    } else if (action === 'categorie-couleur') {
      // Sans redessiner : le clavier resterait ouvert sur un champ qui n'existe plus.
      S.feuille.couleur = el.dataset.cle;
      racine().querySelectorAll('.palette button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b === el));
      });
    } else if (action === 'categorie-valider') {
      validerCategorie();
    } else if (action === 'categorie-supprimer') {
      var genre = S.feuille.sorte;
      var visee = categorieNommee(genre, S.feuille.uuid);
      var restantes = visee ? rangsDuProjet(genre, visee.cible).filter(function (c) { return c.uuid !== visee.uuid; }) : [];
      if (restantes.some(ordinaire) && activesDe(genre, visee).length > 0) {
        ouvrirFeuille({
          quoi: 'suppression', sorte: genre, cible: visee.cible, uuid: visee.uuid, vers: RANGS[genre].autres(restantes).uuid,
        });
      } else {
        supprimerCategorie(genre, visee);
      }
    } else if (action === 'categorie-vers') {
      S.feuille.vers = el.dataset.cle || null;
      render();
    } else if (action === 'categorie-supprimer-oui') {
      var f = S.feuille;
      if (f.vers !== null && !categorieNommee(f.sorte, f.vers)) return categorieDisparue(f.sorte);
      supprimerCategorie(f.sorte, categorieNommee(f.sorte, f.uuid), f.vers);
    } else if (action === 'famille-nouvelle') {
      ouvrirFeuille(Object.assign({ quoi: 'famille', ancienne: null, nom: '', cochees: [], neuve: '' }, rangementMontre()), el);
    } else if (action === 'famille-case') {
      var cochee = S.feuille.cochees.indexOf(el.dataset.cle) !== -1;
      S.feuille.cochees = cochee ? S.feuille.cochees.filter(function (uuid) { return uuid !== el.dataset.cle; })
        : S.feuille.cochees.concat(el.dataset.cle);
      el.setAttribute('aria-checked', String(!cochee));
      repeindreSaisie();
      // Le clavier du nom couvre le bas de la fenêtre, donc le bouton.
      if (champActif()) document.activeElement.blur();
    } else if (action === 'famille-supprimer') {
      supprimerFamille();
    } else if (action === 'backlog-projet') {
      choisirProjet(S.ecran, el.dataset.cle);
    } else if (action === 'backlog-choix') {
      ouvrirListe(el);
    } else if (action === 'ticket-rond') {
      basculerRond(el.dataset.uuid);
    } else if (action === 'ticket-enregistrer') {
      fermerNote();
    } else if (action === 'ticket-fait') {
      terminerOuvert();
    } else if (action === 'ticket-prioritaire') {
      regler({ prioritaire: S.reglages.prioritaire !== true });
    } else if (action === 'ticket-rappel') {
      regler({ rappel: S.reglages.rappel !== true });
      if (S.reglages.rappel) signaler('Il se montrera sur l\'accueil du Cockpit.', '', null, true);
    } else if (action === 'ticket-date') {
      choisirDate();
    } else if (action === 'date-nature') {
      S.feuille.nature = el.dataset.cle;
      render();
    } else if (action === 'date-valider') {
      if (dateEntiere(S.feuille)) dater(S.feuille.jour, S.feuille.nature === 'rdv' ? Core.heureNormalisee(S.feuille.heure) : '');
    } else if (action === 'date-retirer') {
      dater('', '');
    } else if (action === 'ticket-liens') {
      lireSaisie();
      var liens = Core.liensPropres(S.reglages.liens);
      ouvrirFeuille({
        quoi: 'liens', depart: JSON.stringify(liens), liens: liens.length > 0 ? liens : [{ libelle: '', url: '' }],
      });
    } else if (action === 'feuille-retour') {
      reculer();
    } else if (action === 'feuille-fermer') {
      fermerFeuilles();
    } else if (action === 'echanges-ouvrir') {
      poserDessus('echanges');
    } else if (action === 'riche') {
      outilRicheAgir(el.dataset.outil);
    } else if (action === 'ouvrir-calendrier-fiche') {
      var baseFiche = Core.dateValide(S.fiche.date_valeur) ? S.fiche.date_valeur : Core.dateISO();
      S.calendrier = {
        annee: Number(baseFiche.slice(0, 4)),
        mois: Number(baseFiche.slice(5, 7)) - 1,
      };
      render();
    } else if (action === 'cal-mois') {
      // Le calendrier d'une fiche, ou celui d'un ticket ouvert.
      var calendrier = S.calendrier || S.feuille;
      var d = new Date(calendrier.annee, calendrier.mois + Number(el.dataset.delta), 1);
      Object.assign(calendrier, { annee: d.getFullYear(), mois: d.getMonth() });
      render();
    } else if (action === 'cal-jour') {
      if (S.calendrier) S.fiche.date_valeur = el.dataset.iso;
      else S.feuille.jour = el.dataset.iso;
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
      liensSaisis().push({ libelle: '', url: '' });
      render();
    } else if (action === 'fiche-retirer-lien') {
      liensSaisis().splice(Number(el.dataset.index), 1);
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
      poserDessus('liaison');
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

    // ---- Courses ----
    } else if (action === 'courses-vue') {
      changerVueCourses(el.dataset.cible);
    } else if (action === 'courses-rapides') {
      S.rapidesCourses = !S.rapidesCourses;
      render();
    } else if (action === 'courses-plier') {
      // Ce qu'on voit ouvert le reste : le premier l'était peut-être sans qu'on l'ait demandé.
      var ouverts = {};
      magasinsDuMoment().forEach(function (m, rang) { ouverts[m.cle] = magasinOuvert(m.cle, rang); });
      ouverts[el.dataset.cible] = !ouverts[el.dataset.cible];
      S.magasinsOuverts = Object.assign({}, S.magasinsOuverts, ouverts);
      render();
    } else if (action === 'courses-cocher' || action === 'courses-pris') {
      var visee = articlesCourses().filter(function (a) { return a.uuid === el.dataset.cible; })[0];
      if (!visee) return;
      // Décoché, il perd aussi sa précision.
      if (action === 'courses-cocher' && visee.uuid === S.saisieCourses) oublierPrecision();
      changerCourses([visee.uuid], action === 'courses-pris' ? { pris: !visee.pris } : { coche: !visee.coche });
      render();
    } else if (action === 'courses-retirer') {
      changerCourses([el.dataset.cible], { coche: false });
      fermerPrecision();
    } else if (action === 'courses-preciser') {
      if (S.saisieCourses === el.dataset.cible) return fermerPrecision();
      // D'un article à l'autre, c'est la même fenêtre.
      if (!S.saisieCourses) avancer();
      S.saisieCourses = el.dataset.cible;
      render();
      var saisie = racine().querySelector('.course-saisie');
      if (saisie) saisie.scrollIntoView({ block: 'nearest' });
    } else if (action === 'courses-fermer-saisie') {
      fermerPrecision();
    } else if (action === 'courses-passer') {
      if (S.passesCourses[el.dataset.cible]) delete S.passesCourses[el.dataset.cible];
      else S.passesCourses[el.dataset.cible] = true;
      garderPasses();
      render();
    } else if (action === 'courses-tout-decocher') {
      var combien = cochesCourses().length;
      if (combien === 0) return;
      S.confirmation = {
        titre: 'Tout décocher ?',
        texte: pluriel(combien, 'article') + (combien === 1 ? ' quitte' : ' quittent') +
          ' ta liste, ici et sur le PC, avec les quantités et les commentaires.',
        libelle: 'Tout décocher',
        action: function () {
          oublierPrecision();
          changerCourses(cochesCourses().map(function (a) { return a.uuid; }), { coche: false });
          signaler(pluriel(combien, 'article') + (combien === 1 ? ' décoché.' : ' décochés.'));
          render();
        },
      };
      render();
    } else if (action === 'courses-envoyer') {
      envoyerCoursesParFichier();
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

  // ---- Ouvert par un raccourci de l'icône, ou par « Partager » d'une autre appli (25-12-2026) ----
  //
  // Le service worker met le texte partagé de côté (`sw.js`), l'application en fait une note. À ne pas défaire :
  //  - la copie de côté ne se jette qu'une fois la note au stockage ;
  //  - la note porte l'identifiant du partage : reprise deux fois, elle reste une seule note, et ce qu'on y a
  //    corrigé entre-temps ne bouge pas ;
  //  - ce qui attend se reprend à CHAQUE ouverture, pas seulement à celle du partage.
  var PARTAGES = 'cockpit-partages';
  // Ce que demande l'adresse : 'note', 'jour', 'liste', 'partage', ou `null`.
  var demande = null;

  function lireDemande() {
    demande = new URLSearchParams(location.search).get('ouvrir');
    if (demande === 'jour') S.ecran = 'jour';
    if (demande === 'liste') {
      S.ecran = 'courses';
      S.vueCourses = 'liste';
    }
    // Rechargée plus tard, l'application ne rejoue pas la demande. Un texte derrière « # », lui, garde son
    // adresse jusqu'à ce qu'il soit une note.
    if (location.search && !partageDeLAdresse()) history.replaceState(null, '', location.pathname);
  }

  // ⚠️ Une adresse s'écrit aussi à la main : ce qui n'a pas la forme d'un partage ne devient pas une note.
  function partageDeLAdresse() {
    if (demande !== 'partage' || location.hash.length < 2) return null;
    try {
      var p = JSON.parse(decodeURIComponent(location.hash.slice(1)));
      return /^[0-9a-f-]{36}$/.test(p.uuid) && !isNaN(Date.parse(p.recu_le)) ? p : null;
    } catch (e) {
      return null;
    }
  }

  // Rend la note, ou `null` si le partage ne contenait rien.
  function noterPartage(p) {
    var texte = Core.texteDuPartage(p);
    var deja = dansLaListe('notes', p.uuid);
    if (deja || Core.noteVide(texte)) return Promise.resolve(deja);
    var recu = new Date(p.recu_le);
    // Le texte est dans la naissance : si une autre fenêtre vient de créer la note, la sienne reste.
    return Store.ecrireNote(p.uuid, {}, {
      texte: texte, date: Core.dateISO(recu), cree_le: Core.horodatage(recu), epinglee: false, cible: null, cible_nom: '',
    }).then(function (note) {
      retenir(note, 'notes');
      return note;
    });
  }

  // Tout ce qui attend, le plus ancien d'abord. Rend les notes, sans les partages vides.
  function prendrePartages() {
    var notes = [];
    function suivre(attendus) {
      return attendus.reduce(function (suite, a) {
        return suite.then(function () { return noterPartage(a.partage); }).then(function (note) {
          if (note) notes.push(note);
          return a.jeter();
        });
      }, Promise.resolve());
    }
    var ecrit = partageDeLAdresse();
    return suivre(!ecrit ? [] : [{
      partage: ecrit, jeter: function () { history.replaceState(history.state, '', location.pathname); },
    }]).then(function () {
      return global.caches ? caches.has(PARTAGES) : false;
    }).then(function (attente) {
      if (!attente) return null;
      return caches.open(PARTAGES).then(function (cache) {
        return cache.keys().then(function (cles) {
          return Promise.all(cles.map(function (cle) {
            return cache.match(cle).then(function (r) { return r.json(); }).then(function (partage) {
              return { partage: partage, jeter: function () { return cache.delete(cle); } };
              // Un seul illisible ne retient pas les autres.
            }).catch(function () { return null; });
          }));
        });
      }).then(function (attendus) {
        return suivre(attendus.filter(Boolean));
      });
    }).then(function () { return notes; });
  }

  // Une fois tout chargé. Une fiche à moitié remplie, revenue à l'ouverture, reste devant.
  // Les champs d'une petite fenêtre, et ce qu'ils y remplissent.
  var CHAMPS_FEUILLE = { 'categorie-nom': 'nom', 'colonne-famille': 'famille', 'famille-contenu': 'neuve' };

  function repondreDemande() {
    var occupe = estDessus();
    return prendrePartages().then(function (notes) {
      var derniere = notes[notes.length - 1];
      if (derniere && !occupe) ouvrirNote(derniere, false, 'notes');
      if (derniere) signalerSucces(notes.length === 1 ? 'Enregistré dans tes notes.' : pluriel(notes.length, 'note') + ' enregistrées.');
      else if (demande === 'partage') signalerErreur('Rien à enregistrer : ce partage ne contenait pas de texte.');
      else if (demande === 'note' && !occupe) {
        ouvrirNote(null, false, 'notes');
        champRiche().focus();
      }
    }).catch(function (e) {
      signalerErreur('Le texte partagé n\'est pas encore une note. Il est gardé, et reviendra à la prochaine ouverture. ' +
        String((e && e.message) || e));
    });
  }

  function demarrer() {
    lireDemande();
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
      if (CHAMPS_FEUILLE[e.target.id] && e.key === 'Enter') {
        e.preventDefault();
        // Il manque encore quelque chose : le clavier s'en va, on voit quoi.
        if (etatSaisie(S.feuille).possible) validerCategorie();
        else e.target.blur();
        return;
      }
      if (e.target.id === 'ticket-heure' && e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('date-valider').click();
        return;
      }
      // Entrée dans le titre d'une idée ou d'un ticket : on passe à la page.
      if (e.target.id === 'idee-titre' && e.key === 'Enter') {
        e.preventDefault();
        champRiche().focus();
        return;
      }
      var champ = champRiche();
      if (!champ || (e.target !== champ && !champ.contains(e.target))) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        gesteRiche(function (c) { return Core.entreeRiche(c.lignes, c.debut, c.fin, !e.shiftKey); });
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        // Sans effet sur les lignes, l'effacement reste celui du moteur.
        if (effacerLignes(e.key === 'Delete' ? 1 : -1)) e.preventDefault();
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
    // Un clavier d'écran ne dit pas toujours quelle touche il presse : mêmes gestes, demandés autrement.
    // (Quand `keydown` s'en est déjà chargé, rien n'arrive ici.)
    racine().addEventListener('beforeinput', function (e) {
      if (e.target !== champRiche() || !e.cancelable || e.isComposing) return;
      var fait = false;
      if (e.inputType === 'insertParagraph') {
        fait = gesteRiche(function (c) { return Core.entreeRiche(c.lignes, c.debut, c.fin); });
      } else if (e.inputType === 'deleteContentBackward' || e.inputType === 'deleteByCut') {
        fait = effacerLignes(-1);
      }
      if (fait) e.preventDefault();
    });
    ['copy', 'cut'].forEach(function (nom) {
      racine().addEventListener(nom, function (e) {
        var texte = e.target.closest && e.target.closest('.champ-riche-js') ? copieRiche() : null;
        if (texte === null) return;
        e.preventDefault();
        e.clipboardData.setData('text/plain', texte);
        if (nom === 'cut') {
          gesteRiche(function (c) { return Core.supprimerSelectionRiche(c.lignes, c.debut, c.fin); });
        }
      });
    });
    // Un clavier qui compose tout ce qu'il écrit : repeindre pendant qu'il compose le perdrait.
    racine().addEventListener('compositionend', function (e) {
      if (e.target === champRiche()) puceAuTiret();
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
      // Colonne, date, maturité : un appui change aussi la fiche en cours.
      enregistrerBrouillon();
    });
    // Un doigt posé, un défilement, une touche : l'écran est occupé pour un instant.
    ['pointerdown', 'pointerup', 'scroll', 'keydown', 'input'].forEach(function (geste) {
      document.addEventListener(geste, function () { dernierGeste = Date.now(); }, { capture: true, passive: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        // L'appli peut être ouverte deux fois (l'icône et Chrome) : l'autre a pu écrire.
        if (S.pret) {
          relireNotes().then(suivreNoteOuverte).then(listeBientot).catch(function () {})
            .then(garderCourses).then(coursesBientot).then(echanger);
        }
      } else {
        // L'application passe derrière : le téléphone peut la fermer sans prévenir.
        mettreALAbri().then(echanger);
      }
    });
    window.addEventListener('pagehide', mettreALAbri);
    history.scrollRestoration = 'manual';
    window.addEventListener('popstate', surRetour);
    ['click', 'keydown'].forEach(function (geste) {
      document.addEventListener(geste, function () {
        appui = true;
        accorderBientot();
      }, true);
    });
    // Rechargée plus loin dans son chemin, l'appli repart de son premier écran : l'historique aussi.
    histo = plafond = rangHistorique();
    window.addEventListener('online', echanger);
    setInterval(function () {
      if (document.visibilityState === 'visible') echanger();
    }, INTERVALLE);
    // Cases et listes déroulantes des Courses : `change`, et re-rendu — ce sont des
    // filtres, pas une frappe, il n'y a pas de curseur à préserver.
    racine().addEventListener('change', function (e) {
      var champ = e.target;
      var quoi = champ && champ.dataset && champ.dataset.action;
      if (quoi === 'note-projet') {
        // Un menu garde le focus : sans cela, l'écran se croirait occupé pour toujours.
        champ.blur();
        lireSaisie();
        changerProjet(champ.value || null);
      } else if (quoi === 'idee-categorie') {
        champ.blur();
        lireSaisie();
        var voulue = categoriesDuProjet(S.cible).filter(function (c) { return c.uuid === champ.value; })[0];
        if (champ.value === 'nouvelle') return nouvelleCategorie('categories', S.cible, true);
        if (voulue) changerCategorie(voulue);
        render();
        if (!voulue) signalerErreur('Cette catégorie n\'est plus là : elle a été supprimée sur le PC.');
      } else if (quoi === 'ticket-colonne') {
        champ.blur();
        lireSaisie();
        var colonne = categorieNommee('colonnes', champ.value);
        if (champ.value === 'nouvelle') return nouvelleCategorie('colonnes', S.cible, true);
        if (colonne) changerColonne(colonne);
        render();
        if (!colonne) signalerErreur('Cette colonne n\'est plus là : elle a été supprimée sur le PC.');
      } else if (quoi === 'courses-enseigne') {
        champ.blur();
        changerCourses([champ.dataset.cible], { enseigne_id: champ.value === '' ? null : Number(champ.value) });
        render();
      }
    });
    racine().addEventListener('input', function (e) {
      var champ = e.target;
      if (!champ) return;
      // Reprendre la frappe efface le message, et son minuteur avec lui.
      effacerMessage();
      if (champ.id === 'notes-recherche') {
        var vue = S.vues[S.ecran];
        suivreRecherche(vue.recherche, champ.value);
        if (vue.recherche.trim() === '') vue.projetCherche = vue.trouve = null;
        vue.recherche = champ.value;
        repeindreListe();
        return;
      }
      if (champ.id === 'idee-titre') {
        arreterDictee();
        var saisi = Core.separerIdee(champ.value);
        var page = Core.separerIdee(S.texte).page;
        var coupe = champ.value.indexOf('\n') !== -1;
        if (coupe) saisi.page = Core.pucerRiche(saisi.page);
        S.texte = Core.joindreIdee(saisi.titre, saisi.page.trim() ? saisi.page + (page ? '\n' + page : '') : page);
        garderBientot();
        // Un texte de plusieurs lignes collé ici : la première est le titre, le reste va à la page.
        if (coupe) {
          champRiche().focus();
          repeindreTexte();
        }
        return;
      }
      if (champ.id === 'ticket-heure') {
        S.feuille.heure = champ.value;
        document.getElementById('date-valider').disabled = !dateEntiere(S.feuille);
        return;
      }
      if (CHAMPS_FEUILLE[champ.id]) {
        S.feuille[CHAMPS_FEUILLE[champ.id]] = champ.value;
        repeindreSaisie();
        return;
      }
      if (champ.id === 'liaison-code') {
        S.codeSaisi = champ.value;
        return;
      }
      // Champ riche (fiche ou note) : le DOM vient d'être modifié par la frappe,
      // on le relit. Aucun repeint ici — ce serait perdre le curseur à chaque touche — sauf pour une puce.
      if (champ.classList && champ.classList.contains('champ-riche-js')) {
        if (/^insert/.test(e.inputType) && !e.isComposing && puceAuTiret()) return;
        var lu = Core.ecrireModeleRiche(lireRiche(champ, null).lignes);
        rangerTexteRiche(champ, lu);
        champ.classList.toggle('saisie-riche-vide', lu === '');
        return;
      }
      // Champs des Courses : même règle, l'état suit la frappe SANS redessiner. La recherche ne recompose
      // que la liste, et seulement quand la frappe s'arrête.
      var actionChamp = champ.dataset && champ.dataset.action;
      if (actionChamp === 'courses-recherche') {
        suivreRecherche(S.rechercheCourses, champ.value);
        S.rechercheCourses = champ.value;
        if (S.minuteurRecherche) clearTimeout(S.minuteurRecherche);
        S.minuteurRecherche = setTimeout(function () {
          S.minuteurRecherche = null;
          var liste = document.getElementById('courses-articles');
          if (liste) liste.innerHTML = magasinsCourses();
        }, 250);
        return;
      }
      if (actionChamp === 'courses-quantite' || actionChamp === 'courses-commentaire') {
        var precision = {};
        precision[actionChamp === 'courses-quantite' ? 'quantite' : 'commentaire'] = champ.value;
        changerCourses([champ.dataset.cible], precision);
        rafraichirEtat();
        return;
      }
      // Champs de la fiche Ticket/Idée (data-champ) : l'état suit la frappe, SANS re-rendu
      // — re-rendre à chaque touche ferait perdre le focus, comme pour la saisie libre.
      var nom = champ.dataset && champ.dataset.champ;
      if (!nom) return;
      brouillonBientot();
      if (nom === 'lien-libelle' || nom === 'lien-url') {
        var lien = liensSaisis()[Number(champ.dataset.index)];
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
    Store.mettreANiveau()
      .then(reprendreBacklogs)
      .then(charger)
      .then(remettreBrouillon)
      .then(function () {
        S.pret = true;
        render();
        return repondreDemande();
      })
      .then(function () { echanger(); })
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

  // À la première ouverture, ce qu'un `backlogs.json` reçu par une version d'avant portait déjà : le
  // relais dirait « inchangé » et ne le rendrait plus. ⚠️ Une seule fois par sorte : rejoué plus tard, ce
  // vieux fichier reprendrait une idée ou un ticket corrigé ici sans l'envoyer d'abord.
  var REPRISES = {
    idees: ['Idées', Store.adopterIdees], categories: ['Catégories', Store.adopterCategories],
    tickets: ['Tickets', Store.adopterTickets], colonnes: ['Colonnes', Store.adopterColonnes],
  };

  function reprendreBacklogs() {
    return Object.keys(REPRISES).reduce(function (suite, sorte) {
      return suite.then(function () { return Store.listerNotes(sorte); }).then(function (ici) {
        return ici.length > 0 ? null : Store.lireReferentiel('backlogs').then(function (texte) {
          var lu = texte ? Core.parseReferentiel(texte) : null;
          return lu && lu.ok && lu[sorte] ? REPRISES[sorte][1](lu[sorte]) : null;
        });
      }).catch(function (e) {
        signalerErreur(REPRISES[sorte][0] + ' illisibles sur ce téléphone : ' + String((e && e.message) || e));
      });
    }, Promise.resolve()).then(reprendreFamilles).catch(function () {});
  }

  // La v37 ne gardait pas la famille d'une catégorie : elle est dans ce même fichier. Sans elle, l'écran
  // attendrait que le PC en écrive un autre.
  function reprendreFamilles() {
    return Store.listerNotes('categories').then(function (ici) {
      if (!ici.some(function (c) { return c.famille === undefined; })) return null;
      return Store.lireReferentiel('backlogs').then(function (texte) {
        var lu = texte ? Core.parseReferentiel(texte) : null;
        return lu && lu.ok && lu.categories ? Store.completerFamilles(lu.categories) : null;
      });
    });
  }

  // Tout ce qui est tapé, note ou fiche, passe au stockage.
  function mettreALAbri() {
    arreterDictee();
    lireSaisie();
    enregistrerBrouillon();
    if (S.feuille && S.feuille.quoi === 'liens') return rangerLiens();
    return garderNote();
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
          if (!champActif()) render();
        }
      })
      .catch(function () {});
  }

  global.CockpitNotes = { demarrer: demarrer, _etat: S, _pas: function () { return chemin.length + (questionPosee() ? 1 : 0); } };
  document.addEventListener('DOMContentLoaded', demarrer);
})(window);

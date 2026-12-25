// store.js — STOCKAGE de l'application mobile de notes (IndexedDB).
//
// Trois magasins, une seule règle d'or : **rien n'est jamais purgé**. Une note supprimée change
// d'état, elle ne disparaît pas : « Tout renvoyer » répare le PC après une restauration de
// sauvegarde, et suppose que le téléphone a tout gardé.
//
// Depuis le 23-12-2026, une note envoyée se corrige. Le magasin `envois` ne sert plus qu'à
// savoir, une fois, ce que l'ancienne version avait déjà envoyé (`mettreANiveau`).
//
// **Le service worker ne touche JAMAIS ce magasin** : une mise à jour de l'application ne
// peut donc pas perdre une note.
(function (global) {
  'use strict';

  var NOM_BASE = 'cockpit-notes-mobile';
  var VERSION_BASE = 1;
  // Les idées, les tickets et ce qui les range (24-12-2026) ont chacun leur base : monter la version de
  // celle des notes l'aurait bloquée tant qu'une ancienne page restait ouverte.
  var BASES_A_PART = {
    idees: 'cockpit-idees-mobile', categories: 'cockpit-categories-mobile',
    tickets: 'cockpit-tickets-mobile', colonnes: 'cockpit-colonnes-mobile',
  };
  var Core = global.Core;
  var base = null;
  var basesAPart = {};

  function ouvrirAPart(magasin) {
    if (basesAPart[magasin]) return Promise.resolve(basesAPart[magasin]);
    return new Promise(function (resoudre, rejeter) {
      var requete = indexedDB.open(BASES_A_PART[magasin], 1);
      requete.onupgradeneeded = function () {
        requete.result.createObjectStore(magasin, { keyPath: 'uuid' });
      };
      requete.onsuccess = function () {
        basesAPart[magasin] = requete.result;
        resoudre(requete.result);
      };
      requete.onerror = function () {
        rejeter(requete.error || new Error('base « ' + magasin + ' » indisponible'));
      };
    });
  }

  function ouvrir() {
    if (base) return Promise.resolve(base);
    return new Promise(function (resoudre, rejeter) {
      var requete = indexedDB.open(NOM_BASE, VERSION_BASE);
      requete.onupgradeneeded = function () {
        var db = requete.result;
        // Migration additive, gardée : une version future ajoute sans jamais casser.
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'uuid' });
        if (!db.objectStoreNames.contains('envois')) db.createObjectStore('envois', { keyPath: 'uuid' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'cle' });
      };
      requete.onsuccess = function () {
        base = requete.result;
        resoudre(base);
      };
      requete.onerror = function () {
        rejeter(requete.error || new Error('base locale indisponible'));
      };
    });
  }

  function transaction(magasins, mode) {
    return (BASES_A_PART[magasins[0]] ? ouvrirAPart(magasins[0]) : ouvrir()).then(function (db) {
      return db.transaction(magasins, mode);
    });
  }

  function promesse(requete) {
    return new Promise(function (resoudre, rejeter) {
      requete.onsuccess = function () { resoudre(requete.result); };
      requete.onerror = function () { rejeter(requete.error); };
    });
  }

  // Met les données à l'abri du nettoyage automatique du navigateur. Appelée au premier
  // geste utilisateur, idempotente, et tolérante à l'absence de l'API.
  function demanderPersistance() {
    if (!navigator.storage || !navigator.storage.persist) return Promise.resolve(false);
    return navigator.storage.persist().catch(function () { return false; });
  }

  function terminee(t) {
    return new Promise(function (resoudre, rejeter) {
      t.oncomplete = function () { resoudre(); };
      t.onerror = t.onabort = function () { rejeter(t.error || new Error('enregistrement impossible')); };
    });
  }

  // Elles se lisent, s'écrivent et se marquent comme les notes : `sorte` est le nom de leur base ci-dessus,
  // et rien pour les notes.

  // Toutes les notes, corbeille comprise : épinglées, puis les dernières modifiées.
  function listerNotes(sorte) {
    var nom = sorte || 'notes';
    return transaction([nom], 'readonly').then(function (t) {
      return promesse(t.objectStore(nom).getAll())
        .then(sorte === 'categories' || sorte === 'colonnes' ? Core.trierCategories : Core.trierNotes);
    });
  }

  // Les notes d'avant le 23-12-2026 reçoivent ce qui leur manque. Sans effet ensuite.
  function mettreANiveau() {
    return transaction(['notes', 'envois'], 'readwrite').then(function (t) {
      var magasin = t.objectStore('notes');
      var fin = terminee(t);
      promesse(magasin.getAll()).then(function (notes) {
        return promesse(t.objectStore('envois').getAllKeys()).then(function (envoyees) {
          notes.forEach(function (n) {
            var neuve = Core.mettreNoteANiveau(n, envoyees.indexOf(n.uuid) !== -1);
            if (neuve !== n) magasin.put(neuve);
          });
        });
      });
      return fin;
    });
  }

  var NAISSANCES = {
    notes: { genre: 'note', charge: null, epinglee: false, etat: 'active', transmis_le: '' },
    idees: { genre: 'note', charge: null, epinglee: false, etat: 'active', transmis_le: '' },
    // ⚠️ Pas de `famille` ici : la donner d'office, à la première correction, à une catégorie d'avant la v38
    // effacerait celle qu'elle a au PC.
    categories: { etat: 'active', vers: null, transmis_le: '' },
    tickets: { etat: 'active', transmis_le: '' },
    colonnes: { etat: 'active', vers: null, famille: null, terminale: false, transmis_le: '' },
  };
  var INTROUVABLES = {
    notes: 'Note introuvable.', idees: 'Idée introuvable.', categories: 'Catégorie introuvable.',
    tickets: 'Ticket introuvable.', colonnes: 'Colonne introuvable.',
  };

  // La SEULE façon d'écrire une note : lire, changer, dater après la version en place, reposer,
  // en une transaction. `naissance` : ce qu'il faut pour la créer si elle n'existe pas encore.
  // Écrire dans une note que le PC vient de jeter la ressort : sinon la frappe irait à la
  // corbeille sans qu'on le voie.
  function ecrireNote(uuid, champs, naissance, sorte) {
    var nom = sorte || 'notes';
    return transaction([nom], 'readwrite').then(function (t) {
      var magasin = t.objectStore(nom);
      var fin = terminee(t);
      return promesse(magasin.get(uuid)).then(function (note) {
        if (!note && !naissance) throw new Error(INTROUVABLES[nom]);
        var suite = Object.assign({}, NAISSANCES[nom], note || naissance, champs, { uuid: uuid });
        if (champs.texte !== undefined && !champs.etat && /^(corbeille|effacee)$/.test(suite.etat)) suite.etat = 'active';
        suite.modifie_le = Core.heureApres(note && note.modifie_le);
        magasin.put(suite);
        return fin.then(function () { return suite; });
      });
    });
  }

  // `parties` : les notes telles qu'envoyées. Une note corrigée pendant l'envoi garde une heure
  // différente de celle qu'on marque : elle repartira.
  function marquerTransmises(parties, sorte) {
    var nom = sorte || 'notes';
    return transaction([nom], 'readwrite').then(function (t) {
      var magasin = t.objectStore(nom);
      parties.forEach(function (partie) {
        promesse(magasin.get(partie.uuid)).then(function (note) {
          if (note) magasin.put(Object.assign({}, note, { transmis_le: partie.modifie_le }));
        });
      });
      return terminee(t);
    });
  }

  // Pose les notes du PC, en une transaction : une frappe enregistrée au même moment passe
  // avant ou après, jamais au milieu.
  function adopterNotes(notes, corbeille) {
    return adopter('notes', function (locales) { return Core.fusionnerNotes(locales, notes, corbeille); });
  }

  function adopterIdees(recues) {
    return adopter('idees', function (locales) { return Core.fusionnerIdees(locales, recues); });
  }

  function adopterCategories(recues) {
    return adopter('categories', function (locales) { return Core.fusionnerCategories(locales, recues); });
  }

  function completerFamilles(recues) {
    return adopter('categories', function (locales) { return Core.completerFamilles(locales, recues); });
  }

  function adopterTickets(recus) {
    return adopter('tickets', function (locales) { return Core.fusionnerTickets(locales, recus); });
  }

  function adopterColonnes(recues) {
    return adopter('colonnes', function (locales) { return Core.fusionnerCategories(locales, recues); });
  }

  function adopter(nom, fusion) {
    return transaction([nom], 'readwrite').then(function (t) {
      var magasin = t.objectStore(nom);
      var fin = terminee(t);
      promesse(magasin.getAll()).then(function (locales) {
        fusion(locales).forEach(function (n) { magasin.put(n); });
      });
      return fin;
    });
  }

  // Les deux référentiels reçus du PC, persistés tels quels et relus au démarrage.
  function enregistrerReferentiel(genre, contenu) {
    return transaction(['meta'], 'readwrite').then(function (t) {
      return promesse(t.objectStore('meta').put({ cle: 'ref_' + genre, valeur: contenu }));
    });
  }

  function lireReferentiel(genre) {
    return transaction(['meta'], 'readonly').then(function (t) {
      return promesse(t.objectStore('meta').get('ref_' + genre)).then(function (l) {
        return l ? l.valeur : null;
      });
    });
  }

  // Le dernier lot fabriqué est CONSERVÉ (nom + contenu). Un téléchargement peut échouer,
  // un fichier peut se perdre dans les Téléchargements : on doit pouvoir le refabriquer à
  // l'identique sans rien renvoyer ni rien dupliquer.
  function enregistrerDernierLot(lot) {
    return transaction(['meta'], 'readwrite').then(function (t) {
      return promesse(t.objectStore('meta').put({ cle: 'dernier_lot', valeur: lot }));
    });
  }

  function lireDernierLot() {
    return transaction(['meta'], 'readonly').then(function (t) {
      return promesse(t.objectStore('meta').get('dernier_lot')).then(function (l) {
        return l ? l.valeur : null;
      });
    });
  }

  // ---- Courses (18-08-2026) ---------------------------------------------------
  //
  // ⚠️ **Aucune migration d'IndexedDB.** Le magasin `meta` est un clé/valeur générique :
  // le référentiel des courses, les coches locales, les « pris » et le dernier lot
  // d'envoi y entrent par leur clé, sans toucher ni au schéma ni à `VERSION_BASE`. Un
  // téléphone qui ouvre cette version ne peut donc perdre ni une note non envoyée, ni sa
  // file d'envoi — une montée de version aurait été un risque pris pour rien.
  //
  // Les coches et les « pris » sont **purement locaux** : ils ne partent au PC que par un
  // fichier que Julien dépose lui-même, et le « pris » ne part jamais (la liste éphémère
  // est jetable, SPEC §6).

  // Tenu pour écrit une fois la transaction finie : l'appli fermée juste avant perdrait la valeur.
  function ecrireMeta(cle, valeur) {
    return transaction(['meta'], 'readwrite').then(function (t) {
      t.objectStore('meta').put({ cle: cle, valeur: valeur });
      return terminee(t);
    });
  }

  function lireMeta(cle, defaut) {
    return transaction(['meta'], 'readonly').then(function (t) {
      return promesse(t.objectStore('meta').get(cle)).then(function (l) {
        return l ? l.valeur : defaut;
      });
    });
  }

  global.Store = {
    ouvrir: ouvrir,
    demanderPersistance: demanderPersistance,
    listerNotes: listerNotes,
    mettreANiveau: mettreANiveau,
    ecrireNote: ecrireNote,
    marquerTransmises: marquerTransmises,
    adopterNotes: adopterNotes,
    adopterIdees: adopterIdees,
    adopterCategories: adopterCategories,
    completerFamilles: completerFamilles,
    adopterTickets: adopterTickets,
    adopterColonnes: adopterColonnes,
    enregistrerReferentiel: enregistrerReferentiel,
    lireReferentiel: lireReferentiel,
    enregistrerDernierLot: enregistrerDernierLot,
    lireDernierLot: lireDernierLot,
    ecrireMeta: ecrireMeta,
    lireMeta: lireMeta,
  };
})(window);

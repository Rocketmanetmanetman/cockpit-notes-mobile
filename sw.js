// sw.js — service worker de l'application mobile de notes.
//
// Trois règles, et rien d'autre :
//  1. **Hors-ligne d'abord** : la coquille est pré-mise en cache et servie depuis le cache.
//  2. **Il ne touche JAMAIS IndexedDB.** Une mise à jour de l'application ne peut donc pas
//     perdre une note. Le cache de la coquille ne contient que des fichiers statiques.
//  3. **Un texte partagé depuis une autre appli est mis de côté AVANT que l'application s'ouvre**,
//     dans un cache à lui (`PARTAGES`). L'application en fait une note, et ne le jette qu'ensuite.
//
// ⚠ **VERSION À INCRÉMENTER À CHAQUE PUBLICATION.** Sans cela, le service worker re-sert sa
// copie et la mise à jour ne parvient jamais au téléphone — le piège de développement le
// plus coûteux de ce genre d'application. `mobile/publier.ps1` refuse de publier tant que
// cette version n'a pas changé.
var CACHE = 'cockpit-notes-v37';
// ⚠ Jamais effacé par une mise à jour, et jamais nommé `cockpit-notes-…` : l'application lit sa version
// dans le nom de l'autre.
var PARTAGES = 'cockpit-partages';

var COQUILLE = [
  './',
  './index.html',
  './styles.css',
  './core.js',
  './store.js',
  './app.js',
  './manifest.webmanifest',
  './icon.svg',
  './icon-maskable.svg',
  './raccourci-note.png',
  './raccourci-jour.png',
  './raccourci-liste.png',
];

self.addEventListener('install', function (evenement) {
  evenement.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // `reload` : jamais la copie que le navigateur aurait gardée, sinon deux versions se mélangent.
      return cache.addAll(COQUILLE.map(function (url) { return new Request(url, { cache: 'reload' }); }));
    }).then(function () {
      return self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', function (evenement) {
  evenement.waitUntil(
    caches.keys().then(function (cles) {
      return Promise.all(
        cles.map(function (cle) {
          return cle === CACHE || cle === PARTAGES ? null : caches.delete(cle);
        }),
      );
    }).then(function () {
      return self.clients.claim();
    }),
  );
});

// Un appui sur la notification « notes à envoyer » (avenant A8) ramène l'application au
// premier plan — ou l'ouvre. C'est le seul rôle du service worker dans cette histoire :
// la notification est posée par la PAGE, jamais par un serveur (il n'y en a pas).
self.addEventListener('notificationclick', function (evenement) {
  evenement.notification.close();
  evenement.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (fenetres) {
      if (fenetres.length > 0) return fenetres[0].focus();
      return self.clients.openWindow('./');
    }),
  );
});

// Un texte partagé (`share_target` du manifeste). Il ne va jamais au réseau : mis de côté ici, puis
// l'application s'ouvre et le prend. Si même cela échoue, il voyage dans l'adresse, derrière le « # », que
// le navigateur garde pour lui.
function garderPartage(requete) {
  var partage = { uuid: self.crypto.randomUUID(), recu_le: new Date().toISOString(), titre: '', texte: '', adresse: '' };
  return requete.formData().then(function (recu) {
    ['titre', 'texte', 'adresse'].forEach(function (champ) { partage[champ] = String(recu.get(champ) || ''); });
    return caches.open(PARTAGES);
  }).then(function (cache) {
    return cache.put('./partages/' + partage.uuid, new Response(JSON.stringify(partage)));
  }).then(function () { return ''; }, function () {
    return '#' + encodeURIComponent(JSON.stringify(partage));
  }).then(function (suite) {
    return Response.redirect(new URL('./?ouvrir=partage' + suite, self.location.href).href, 303);
  });
}

self.addEventListener('fetch', function (evenement) {
  var requete = evenement.request;
  if (requete.method === 'POST' && requete.url === new URL('./partage', self.location.href).href) {
    evenement.respondWith(garderPartage(requete));
    return;
  }
  if (requete.method !== 'GET') return;
  evenement.respondWith(
    // `./?ouvrir=…` (raccourcis, partage) est la même page que `./`.
    caches.match(requete, { ignoreSearch: requete.mode === 'navigate' }).then(function (reponse) {
      if (reponse) return reponse;
      return fetch(evenement.request)
        .then(function (reseau) {
          // On ne met en cache que ce qui appartient à l'application (même origine).
          if (reseau && reseau.ok && reseau.type === 'basic') {
            var copie = reseau.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(evenement.request, copie);
            });
          }
          return reseau;
        })
        .catch(function () {
          // Échec réseau total : on retombe sur la coquille, l'application reste utilisable.
          return caches.match('./index.html');
        });
    }),
  );
});

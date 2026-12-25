# `mobile/` — l'application de notes du téléphone

Les notes, les idées et les tickets du Cockpit sur le téléphone : les mêmes que sur le PC, corrigés des
deux côtés, avec leurs catégories, leurs colonnes et leurs familles. Et les courses. L'application vit **dans ce dépôt** et se
publie par **GitHub Pages**. Le pont avec le PC est **un dossier** Google Drive. L'application
ne parle qu'à **un relais privé**, un petit script qui lit et dépose des fichiers dans ce seul
dossier, et seulement après avoir collé un code de liaison sur le téléphone. Sans liaison,
aucun réseau : tout passe par des fichiers. ⚠️ Ni l'adresse du relais, ni sa clé, ni un code
de liaison ne s'écrivent jamais ici : ces fichiers sont publics.

---

## Avec la liaison

Une note, une idée ou un ticket part quand on le referme, quand l'application passe derrière, ou après dix secondes
sans frappe (ou au retour du réseau). Notes, projets, backlogs et courses du PC arrivent tout
seuls tant que l'application est ouverte.

Même note, même idée ou même ticket corrigé des deux côtés : **la plus récente gagne**, selon l'heure de modification.
La version qui perd est gardée par le PC.

## « Partager » et l'appui long

« Partager » → « Notes », dans une autre appli, crée une note. Le texte ne passe par aucun réseau : le service
worker le met de côté, l'application en fait une note à l'ouverture, réseau ou non. L'appui long sur l'icône
propose « Nouvelle note », « Aujourd'hui » et « Ma liste ». ⚠️ Android n'ajoute ces deux nouveautés à une
application déjà installée qu'après un moment : Chrome vérifie au plus une fois par jour, puis attend que
l'application soit fermée et le téléphone branché, en Wi-Fi.

## Sans liaison, ou si le relais tombe

1. Tu écris des notes sur le téléphone, hors-ligne. Chacune porte un UUID et se range dans
   une file locale (IndexedDB).
2. « Envoyer » (derrière l'état des échanges, en haut à droite) fabrique **un fichier de lot** que le téléphone télécharge. Tu le déposes
   toi-même dans le dossier Google Drive du Cockpit.
3. Sur le PC, « Google Drive pour ordinateur » monte ce dossier en dossier local. Le
   Cockpit le lit tout seul.

Dans l'autre sens, le Cockpit écrit dans le même dossier `notes.json`, `projets.json` (les
projets à proposer) et `backlogs.json` (les tickets, les idées et ce qui les range), que tu charges
sur le téléphone avec le sélecteur de fichier.

---

## Publier sur GitHub Pages

**La PWA est publiée depuis un dépôt public SÉPARÉ**, qui ne contient que ces fichiers
(décision du 29-07-2026, qui remplace le D3 de la spec — celui-ci prévoyait de rendre public
le dépôt Cockpit entier). Motif : rendre le dépôt Cockpit public y publierait aussi les
specs, `CLAUDE.md`, `CLAUDE_WEB.md`, les documents de référence et des chemins personnels.
**Le dépôt Cockpit reste donc local et privé.**

La **source de vérité reste `mobile/`** dans le dépôt Cockpit ; le dépôt public en est une
copie, tenue à jour par [`publier.ps1`](publier.ps1).

**Fait le 29-07-2026** : dépôt <https://github.com/Rocketmanetmanetman/cockpit-notes-mobile>,
poussé depuis `…\refonte\claude code\cockpit-notes-mobile` (dossier frère du dépôt Cockpit).
L'application est servie à
**<https://rocketmanetmanetman.github.io/cockpit-notes-mobile/>**.

*(Pour mémoire, si tout était à refaire : créer un dépôt **public vide** — sans README,
.gitignore ni licence —, `git remote add origin …` puis `git push -u origin main` depuis le
dossier local, et activer Pages : dépôt → **Settings** → **Pages** → Source « Deploy from a
branch », branche `main`, dossier `/ (root)`.)*

Ensuite, publier une modification :

```
powershell -ExecutionPolicy Bypass -File mobile\publier.ps1
```

Il recopie les fichiers, **refuse de publier si la version du cache n'a pas changé** (voir
ci-dessous), commet, et affiche la commande de `push` — qu'il ne lance jamais lui-même.

Rien à construire : pas de bundler, pas de npm, pas de transpilation — ce sont les fichiers
eux-mêmes qui sont servis.

### ⚠ À chaque publication : incrémenter la version du cache

Dans [`sw.js`](sw.js), en tête :

```js
var CACHE = 'cockpit-notes-v1';   //  ← v2, v3, …
```

Sans ça, le service worker re-sert sa copie et la mise à jour **n'arrive jamais** sur le
téléphone. C'est le piège de développement le plus coûteux de ce genre d'application.

Pour forcer une mise à jour sur un téléphone récalcitrant : désinstaller la PWA, vider les
données du site dans Chrome, recharger. **Les notes survivent** (le service worker ne
touche jamais IndexedDB), mais autant envoyer sa file avant, par prudence.

### Installer sur le téléphone

Ouvrir l'adresse dans Chrome Android → menu → « Ajouter à l'écran d'accueil ». Elle
s'ouvre alors en plein écran et fonctionne **entièrement hors-ligne**.

---

## Tester en local

Depuis la racine du dépôt :

```bash
npx vite mobile --port 5174 --strictPort
```

- l'application : <http://localhost:5174/>
- les tests de la logique pure : <http://localhost:5174/tests.html>

---

## Les fichiers

| Fichier | Rôle |
|---|---|
| `core.js` | **Logique pure** : dates, UUID, contrat de fichiers, lecture des référentiels. Sans état, sans DOM, sans stockage — c'est ce qui la rend testable seule. |
| `store.js` | **Stockage** IndexedDB. Rien n'est jamais purgé : une note supprimée change d'état. Toute écriture de note passe par `ecrireNote`, qui la date après la version corrigée. |
| `app.js` | **Interface** : un état unique, un rendu complet, une délégation d'événements. |
| `sw.js` | Service worker hors-ligne. **Ne touche jamais IndexedDB.** Met de côté un texte partagé avant que l'application s'ouvre. |
| `tests.html` | Harnais de tests de `core.js` (ouvrir la page : le bilan est en haut). |
| `index.html`, `styles.css`, `manifest.webmanifest`, `icon*.svg` | Coquille, thème tactile, installabilité, partage et raccourcis. |
| `raccourci-*.png` | Icônes de l'appui long. Android refuse le SVG ici ; dessinées par `raccourcis.mjs`, qui ne se publie pas. |

---

## Le contrat de fichiers

C'est le pivot : tant qu'il est respecté, chaque côté peut être réécrit entièrement.

**Lot — téléphone → PC.** Nom : `lot AAAA-MM-JJ HHhMMmSS <6 hex>.json` (l'ordre
alphabétique des noms est l'ordre chronologique).

```json
{
  "format": "cockpit-notes-lot",
  "version": 5,
  "lot": "<uuid du lot>",
  "genere_le": "AAAA-MM-JJ HH:MM:SS",
  "notes": [
    {
      "uuid": "<uuid de la note>",
      "texte": "corps de la note, séparateurs compris",
      "date": "AAAA-MM-JJ",
      "cible": "proj:3",
      "cible_nom": "Musique",
      "cree_le": "AAAA-MM-JJ HH:MM:SS",
      "genre": "note",
      "charge": null,
      "modifie_le": "AAAA-MM-JJTHH:MM:SS.mmmZ",
      "epinglee": false,
      "etat": "active"
    }
  ],
  "idees": [
    {
      "uuid": "<uuid de l'idée>",
      "titre": "…",
      "description": "…",
      "cible": "proj:3",
      "cible_nom": "Musique",
      "categorie": "<uuid de sa catégorie>",
      "categorie_id": 12,
      "coup_de_coeur": false,
      "etat": "active",
      "modifie_le": "AAAA-MM-JJTHH:MM:SS.mmmZ",
      "cree_le": "AAAA-MM-JJTHH:MM:SS.mmmZ"
    }
  ],
  "categories": [
    {
      "uuid": "<uuid de la catégorie>",
      "cible": "proj:3",
      "libelle": "…",
      "couleur": "ocre",
      "etat": "active",
      "vers": null,
      "modifie_le": "AAAA-MM-JJTHH:MM:SS.mmmZ",
      "famille": "Musique"
    }
  ]
}
```

`cible` vaut `null` pour une note sans projet. `genre` : `note`, `ticket` ou `idee`, et `charge`
porte alors la fiche. `etat` : `active`, `archivee` ou `corbeille`. Un lot peut recontenir des
notes déjà envoyées : le PC compare les heures, il ne crée jamais de doublon. Les versions 1
et 2, d'avant le 23-12-2026, n'avaient pas les trois derniers champs ; un lot sans idée part
encore en version 3, sans la liste `idees`, et un lot sans catégorie en version 4. Une idée a
toujours un projet ; son `etat` vaut `active`, `de_cote` ou `corbeille`. Une catégorie n'est
envoyée que créée, renommée, recolorée, changée de famille ou supprimée ici ; `couleur` est une des douze clés du PC,
`etat` vaut `active` ou `supprimee`, et `vers` désigne alors celle où vont ses idées. `famille` : son nom,
quarante signes au plus, ou `null` si la catégorie n'en a pas. ⚠️ Absente, elle veut dire « ce téléphone ne
la connaît pas » : le PC garde la sienne. Une famille n'est rien d'autre que ce nom, porté par ses catégories ;
le même nom de catégorie peut servir une fois par famille.

**PC → téléphone.** `projets.json` (`format: "cockpit-projets"`), `backlogs.json`
(`cockpit-backlogs`) et `notes.json` (`cockpit-notes`), version 1, réécrits à chaque
génération. `notes.json` porte les notes actives et archivées en entier, et la corbeille réduite
à `{ uuid, modifie_le }`. Une note absente du fichier n'est **jamais** effacée du téléphone.
`backlogs.json` porte les idées de la même façon (`idees`, `idees_de_cote`, `idees_corbeille`), et
`idees_effacees` : celles supprimées pour de bon au PC, seules à disparaître du téléphone. Chaque
catégorie y porte `uuid`, `modifie_le`, `cle_couleur` et `famille`, dans l'ordre d'affichage du PC ; `categories_effacees` dit où sont allées les
idées de celles supprimées. Sans cette liste, le PC est trop ancien : le téléphone ne propose alors
ni d'en créer ni d'en modifier.

Règles communes : JSON UTF-8 indenté, **champs inconnus ignorés**, **version non comprise
refusée proprement** — jamais ingérée à moitié.

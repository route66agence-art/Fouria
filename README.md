# Fouria

Appli de suivi de Fouria pour Vincent et Tina : planning des visites, séances, santé, alimentation et statistiques.

- Appli : https://route66agence-art.github.io/Fouria/
- Démonstration (données d'exemple, rien n'est enregistré) : https://route66agence-art.github.io/Fouria/?demo
- Maquette d'origine : https://route66agence-art.github.io/Fouria/maquette/

## Organisation
- `app/src/` : code source (gabarit HTML, logique, accès Supabase, mode démo).
- `app/supabase.sql` : tables, règles d'accès, stockage des photos. À coller dans le SQL Editor de Supabase.
- `index.html`, `assets/`, `img/`, `sw.js`, `manifest.webmanifest` : appli construite, servie par GitHub Pages.
- `.github/workflows/reveil-supabase.yml` : réveil quotidien du projet Supabase gratuit.

## Reconstruire
```
cd app && npm install && npm run build
```

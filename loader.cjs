// loader.cjs — Point d'entrée pour Phusion Passenger (hébergements cPanel
// comme o2switch, LWS, PlanetHoster…).
//
// Passenger charge le fichier de démarrage en CommonJS et ne sait pas démarrer
// directement une application en modules ES (ESM). Ce petit « pont » est donc
// en CommonJS (.cjs) et importe dynamiquement le serveur, lui en ESM.
//
// Dans cPanel → « Setup Node.js App », renseignez simplement :
//     Application startup file : loader.cjs
//
// Passenger fournit lui-même le port d'écoute : aucune autre configuration
// réseau n'est nécessaire.

import('./server/index.js').catch((err) => {
  console.error('[portail] Échec du démarrage :', err);
  process.exit(1);
});

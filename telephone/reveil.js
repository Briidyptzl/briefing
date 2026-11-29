#!/usr/bin/env node
// Réveil : à l'arrêt de l'alarme du téléphone, lit le briefing puis lance Spotify,
// sur l'Echo s'il est disponible, sinon sur le téléphone.
// Tourne dans Termux (Android), lancé par Tasker. Voir TELEPHONE.md.
//
//   node reveil.js reveil              le scénario complet (appelé par reveil.sh)
//   node reveil.js echo-connexion      une fois : connexion au compte Amazon
//   node reveil.js spotify-connexion   une fois : connexion au compte Spotify
//   node reveil.js appareils           liste les appareils Alexa et Spotify
//   node reveil.js test-echo           force la lecture sur l'Echo
//   node reveil.js test-telephone      force la lecture sur le téléphone
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFile } = require('child_process');

const URL_BRIEFING = 'https://api.github.com/repos/Briidyptzl/briefing/contents/briefing.txt?ref=claude/briefing';
const SPOTIFY_REDIRECTION = 'http://127.0.0.1:8888/callback';
const CARACTERES_PAR_SECONDE = 14; // vitesse de lecture d'Alexa, à ajuster

// ---------- Outils ----------

const chemin = (f) => path.join(__dirname, f);
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const journal = (...m) => console.log(new Date().toLocaleString('fr-FR'), '-', ...m);

function lireJson(fichier, defaut) {
    try {
        return JSON.parse(fs.readFileSync(chemin(fichier), 'utf8'));
    } catch (e) {
        if (defaut !== undefined) return defaut;
        throw new Error(`${fichier} introuvable ou invalide (${e.message})`);
    }
}

function ecrireJson(fichier, objet) {
    fs.writeFileSync(chemin(fichier), JSON.stringify(objet, null, 2), { mode: 0o600 });
}

function lancer(commande, args) {
    return new Promise((ok, ko) =>
        execFile(commande, args, { timeout: 10 * 60 * 1000 }, (err, sortie) => (err ? ko(err) : ok(sortie.trim()))));
}

function avecDelai(promesse, ms, quoi) {
    return Promise.race([promesse, attendre(ms).then(() => { throw new Error(`${quoi} : pas de réponse après ${ms / 1000} s`); })]);
}

const CONFIG = lireJson('config.json');

// ---------- Briefing ----------

async function lireBriefing() {
    const headers = { Accept: 'application/vnd.github.raw', 'User-Agent': 'briefing-reveil' };
    if (CONFIG.github_token) headers.Authorization = 'Bearer ' + CONFIG.github_token;
    const r = await fetch(URL_BRIEFING, { headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`GitHub a répondu ${r.status}`);
    return (await r.text()).trim();
}

// ---------- Alexa (non officiel : alexa-remote2) ----------

function connecterAlexa({ connexion = false } = {}) {
    const Alexa = require('alexa-remote2');
    const cookie = lireJson('alexa-cookie.json', null);
    if (!cookie && !connexion) {
        return Promise.reject(new Error('pas encore connecté à Amazon : lancer « node reveil.js echo-connexion »'));
    }
    const alexa = new Alexa();
    // Amazon renouvelle le cookie à chaque lancement : on garde toujours le dernier.
    alexa.on('cookie', () => ecrireJson('alexa-cookie.json', alexa.cookieData));

    return new Promise((ok, ko) => {
        alexa.init({
            cookie: cookie || undefined,
            proxyOnly: true,
            proxyOwnIp: '127.0.0.1',
            proxyPort: 3456,
            proxyLogLevel: 'warn',
            amazonPage: CONFIG.amazon_page || 'amazon.fr',
            acceptLanguage: 'fr-FR',
            cookieRefreshInterval: 0, // le script ne tourne que quelques minutes
        }, (err) => {
            if (err && connexion && /Please open/.test(err.message)) {
                console.log('\nOuvrez http://127.0.0.1:3456/ dans le navigateur du téléphone et connectez-vous à Amazon.\n');
                return; // init rappellera ce callback une fois la connexion faite
            }
            if (err) return ko(err);
            ok(alexa);
        });
    });
}

function commandeAlexa(alexa, appareil, commande, valeur) {
    return new Promise((ok, ko) =>
        alexa.sendSequenceCommand(appareil.serialNumber, commande, valeur, (err, res) => (err ? ko(err) : ok(res))));
}

async function wifiMaison() {
    if (!CONFIG.wifi_maison) return true;
    try {
        const info = JSON.parse(await lancer('termux-wifi-connectioninfo', []));
        const ssid = String(info.ssid || '').replace(/^"|"$/g, '');
        if (ssid === CONFIG.wifi_maison) return true;
        journal(`Wi-Fi actuel « ${ssid || 'aucun'} » : pas à la maison.`);
    } catch (e) {
        journal('Wi-Fi illisible (Termux:API installé ? autorisation de localisation ?) :', e.message);
    }
    return false;
}

async function echoDisponible(alexa) {
    const appareil = alexa.find(CONFIG.echo_nom);
    if (!appareil) throw new Error(`aucun appareil Alexa nommé « ${CONFIG.echo_nom} » (voir « node reveil.js appareils »)`);
    if (!appareil.online) {
        journal(`« ${CONFIG.echo_nom} » est hors ligne.`);
        return null;
    }
    return appareil;
}

async function surEcho(alexa, appareil, texte) {
    journal('Lecture sur l\'Echo.');
    await commandeAlexa(alexa, appareil, 'volume', CONFIG.volume_echo ?? 40);
    await commandeAlexa(alexa, appareil, 'textCommand', `ouvre ${CONFIG.nom_skill || 'point de brest'}`);
    // On attend la fin de la lecture du briefing avant la musique.
    const secondes = texte ? Math.ceil(texte.length / CARACTERES_PAR_SECONDE) + 8 : 15;
    await attendre(secondes * 1000);

    const nomEcho = CONFIG.echo_nom.toLowerCase();
    const parSpotify = await jouerSpotify((d) => d.name.toLowerCase() === nomEcho).catch((e) => {
        journal('Spotify sur l\'Echo impossible :', e.message);
        return false;
    });
    if (!parSpotify) {
        // L'Echo n'apparaît pas toujours dans Spotify Connect : on demande alors à Alexa.
        journal('Musique demandée à Alexa.');
        await commandeAlexa(alexa, appareil, 'textCommand', `mets ${CONFIG.playlist_nom_alexa} sur spotify`);
    }
}

// ---------- Spotify (API Web officielle, Premium) ----------

function spotifyAuthBasique() {
    return 'Basic ' + Buffer.from(`${CONFIG.spotify_client_id}:${CONFIG.spotify_client_secret}`).toString('base64');
}

async function spotifyJeton() {
    const enregistre = lireJson('spotify-jeton.json', null);
    if (!enregistre) throw new Error('pas encore connecté à Spotify : lancer « node reveil.js spotify-connexion »');
    const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: spotifyAuthBasique() },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: enregistre.refresh_token }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('jeton Spotify refusé : ' + JSON.stringify(j));
    if (j.refresh_token) ecrireJson('spotify-jeton.json', { refresh_token: j.refresh_token });
    return j.access_token;
}

async function spotify(jeton, methode, route, corps) {
    const r = await fetch('https://api.spotify.com/v1' + route, {
        method: methode,
        headers: { Authorization: 'Bearer ' + jeton, ...(corps ? { 'Content-Type': 'application/json' } : {}) },
        body: corps ? JSON.stringify(corps) : undefined,
    });
    if (!r.ok) throw new Error(`Spotify ${methode} ${route} : ${r.status} ${await r.text()}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
}

// Lance la playlist sur le premier appareil Spotify qui convient. Renvoie false si aucun.
async function jouerSpotify(convient) {
    const jeton = await spotifyJeton();
    const { devices } = await spotify(jeton, 'GET', '/me/player/devices');
    const appareil = devices.find(convient);
    if (!appareil) return false;
    const id = encodeURIComponent(appareil.id);
    await spotify(jeton, 'PUT', `/me/player/play?device_id=${id}`, { context_uri: CONFIG.spotify_playlist });
    if (CONFIG.spotify_aleatoire) await spotify(jeton, 'PUT', `/me/player/shuffle?state=true&device_id=${id}`);
    journal(`Spotify joue sur « ${appareil.name} ».`);
    return true;
}

// ---------- Téléphone ----------

async function surTelephone(texte) {
    journal('Lecture sur le téléphone.');
    const parole = texte || 'Le briefing de ce matin n\'a pas pu être récupéré.';
    await lancer('termux-tts-speak', ['-l', 'fr', '-r', String(CONFIG.debit_voix ?? 0.95), parole]);

    // Spotify n'apparaît comme appareil qu'une fois l'application ouverte.
    await lancer('am', ['start', '-a', 'android.intent.action.VIEW', '-d', CONFIG.spotify_playlist]).catch(() => {});
    for (let essai = 0; essai < 5; essai++) {
        await attendre(3000);
        try {
            if (await jouerSpotify((d) => d.type === 'Smartphone')) return;
        } catch (e) {
            journal('Spotify sur le téléphone :', e.message);
            return; // compte non connecté ou refus : inutile d'insister
        }
    }
    journal('Le téléphone n\'est pas apparu dans Spotify : la playlist est seulement ouverte.');
}

// ---------- Scénarios ----------

async function reveil({ forcer } = {}) {
    const texte = await lireBriefing().catch((e) => {
        journal('Briefing indisponible :', e.message);
        return null;
    });

    if (forcer !== 'telephone' && (forcer === 'echo' || await wifiMaison())) {
        try {
            const alexa = await avecDelai(connecterAlexa(), 45000, 'connexion à Amazon');
            const appareil = await echoDisponible(alexa);
            if (appareil) {
                await surEcho(alexa, appareil, texte);
                return;
            }
        } catch (e) {
            journal('Echo inutilisable, repli sur le téléphone :', e.message);
        }
    }
    await surTelephone(texte);
}

async function echoConnexion() {
    await connecterAlexa({ connexion: true });
    console.log('Connexion à Amazon réussie, cookie enregistré dans alexa-cookie.json.');
}

function spotifyConnexion() {
    const portee = 'user-read-playback-state user-modify-playback-state';
    const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
        response_type: 'code', client_id: CONFIG.spotify_client_id, scope: portee, redirect_uri: SPOTIFY_REDIRECTION,
    });
    return new Promise((ok, ko) => {
        const serveur = http.createServer(async (req, res) => {
            const code = new URL(req.url, SPOTIFY_REDIRECTION).searchParams.get('code');
            if (!code) { res.end('En attente...'); return; }
            try {
                const r = await fetch('https://accounts.spotify.com/api/token', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: spotifyAuthBasique() },
                    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: SPOTIFY_REDIRECTION }),
                });
                const j = await r.json();
                if (!r.ok) throw new Error(JSON.stringify(j));
                ecrireJson('spotify-jeton.json', { refresh_token: j.refresh_token });
                res.end('Spotify connecté. Vous pouvez fermer cette page.');
                console.log('Connexion à Spotify réussie, jeton enregistré dans spotify-jeton.json.');
                serveur.close();
                ok();
            } catch (e) {
                res.end('Échec : ' + e.message);
                serveur.close();
                ko(e);
            }
        });
        serveur.listen(8888, '127.0.0.1', () => {
            console.log('\nOuvrez cette adresse dans le navigateur du téléphone :\n\n' + url + '\n');
            lancer('termux-open-url', [url]).catch(() => {});
        });
    });
}

async function appareils() {
    try {
        const alexa = await avecDelai(connecterAlexa(), 45000, 'connexion à Amazon');
        console.log('Appareils Alexa (nom à copier dans « echo_nom ») :');
        for (const a of Object.values(alexa.serialNumbers)) {
            console.log(`  ${a.accountName}  [${a.online ? 'en ligne' : 'hors ligne'}]`);
        }
    } catch (e) {
        console.log('Alexa :', e.message);
    }
    try {
        const { devices } = await spotify(await spotifyJeton(), 'GET', '/me/player/devices');
        console.log('Appareils Spotify actuellement visibles :');
        for (const d of devices) console.log(`  ${d.name}  (${d.type})`);
    } catch (e) {
        console.log('Spotify :', e.message);
    }
}

// Pour l'installateur : un nom d'appareil Alexa par ligne.
async function nomsAlexa() {
    const alexa = await avecDelai(connecterAlexa(), 45000, 'connexion à Amazon');
    for (const a of Object.values(alexa.serialNumbers)) console.log(a.accountName);
}

const actions = {
    'reveil': () => reveil(),
    'noms-alexa': nomsAlexa,
    'test-echo': () => reveil({ forcer: 'echo' }),
    'test-telephone': () => reveil({ forcer: 'telephone' }),
    'echo-connexion': echoConnexion,
    'spotify-connexion': spotifyConnexion,
    'appareils': appareils,
};

const action = actions[process.argv[2] || 'reveil'];
if (!action) {
    console.log('Commandes : ' + Object.keys(actions).join(', '));
    process.exit(1);
}
action().then(() => process.exit(0), (e) => {
    journal('Erreur :', e.message);
    process.exit(1);
});

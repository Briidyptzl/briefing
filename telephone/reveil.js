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
//   node reveil.js menu                fenêtre de choix : passer l'introduction, aller aux infos, à la musique, arrêter
//   node reveil.js aller infos         va directement aux infos (aussi : agenda, musique)
//   node reveil.js passer              passe à la musique (comme « aller musique »)
//   node reveil.js stop                arrête tout
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const URL_DEPOT = 'https://api.github.com/repos/Briidyptzl/briefing/contents/%s?ref=claude/briefing';
const URL_MP3 = 'https://raw.githubusercontent.com/Briidyptzl/briefing/claude/briefing/briefing.mp3';
const SPOTIFY_REDIRECTION = 'http://127.0.0.1:8888/callback';
const CARACTERES_PAR_SECONDE = 13; // vitesse de lecture d'Alexa (débit 95 %), à ajuster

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

// ---------- Commandes pendant le réveil : menu, boutons de la notification ----------
// Le réveil se déroule en étapes. Le menu et les boutons lancent « node reveil.js aller <étape> »
// ou « stop », qui posent un fichier drapeau que le réveil en cours surveille.

const ETAPES = { intro: 0, agenda: 1, infos: 2, musique: 3 };
const NOMS_ETAPES = ['introduction', 'bonjour et agenda', 'infos', 'musique'];
const DRAPEAU_ARRET = 'arret';
const DRAPEAU_SAUT = 'saut';
const ID_NOTIFICATION = 'point-du-matin';
const drapeau = (f) => fs.existsSync(chemin(f));
const lever = (f) => fs.writeFileSync(chemin(f), '');
const baisser = (f) => fs.rmSync(chemin(f), { force: true });

class Arret extends Error {}

function verifierArret() {
    if (drapeau(DRAPEAU_ARRET)) throw new Arret('arrêté depuis le téléphone');
}

// Note l'étape en cours dans etat.json (lu par le menu et les boutons).
function etapeEnCours(n) {
    ecrireJson('etat.json', { ...lireJson('etat.json', {}), etape: n });
    journal(`Étape : ${NOMS_ETAPES[n]}.`);
}

// L'étape demandée (une seule fois), si elle est plus loin que l'étape en cours ; sinon null.
function saut(courante) {
    let demandee;
    try { demandee = Number(fs.readFileSync(chemin(DRAPEAU_SAUT), 'utf8')); } catch { return null; }
    baisser(DRAPEAU_SAUT);
    if (!(demandee > courante)) return null;
    journal(`Demandé depuis le téléphone : aller à « ${NOMS_ETAPES[demandee]} ».`);
    return demandee;
}

// Attend, en surveillant les commandes. Renvoie l'étape demandée (et s'arrête plus tôt), sinon null.
async function patienter(ms, courante) {
    const fin = Date.now() + ms;
    while (Date.now() < fin) {
        verifierArret();
        const s = saut(courante);
        if (s !== null) return s;
        await attendre(500);
    }
    return null;
}

const commandeNode = (a) => `${process.execPath} ${__filename} ${a}`;

function notifier(ou) {
    ouvrirMenu();
    return lancer('termux-notification', [
        '--id', ID_NOTIFICATION, '--title', 'Point du matin', '--content', `Lecture sur ${ou}. Toucher pour le menu.`,
        '--ongoing', '--priority', 'max', '--icon', 'record_voice_over',
        '--action', commandeNode('menu'),
        '--button1', 'Aller aux infos', '--button1-action', commandeNode('aller infos'),
        '--button2', 'Musique', '--button2-action', commandeNode('aller musique'),
        '--button3', 'Arrêter', '--button3-action', commandeNode('stop'),
    ]).catch((e) => journal('Notification impossible (Termux:API installé ?) :', e.message));
}

// La fenêtre de choix s'ouvre d'elle-même au début du réveil (menu_auto: false pour l'éviter).
let processusMenu = null;
function ouvrirMenu() {
    if (CONFIG.menu_auto === false || processusMenu) return;
    processusMenu = spawn(process.execPath, [__filename, 'menu'], { detached: true, stdio: ['ignore', 'inherit', 'inherit'] });
    processusMenu.on('error', () => {});
}

function fermerMenu() {
    if (!processusMenu) return;
    try { process.kill(-processusMenu.pid, 'SIGTERM'); } catch { /* déjà fermé */ }
    processusMenu = null;
}

const retirerNotification = () => lancer('termux-notification-remove', [ID_NOTIFICATION]).catch(() => {});

// ---------- Briefing ----------

async function telechargerDepot(nom) {
    const headers = { Accept: 'application/vnd.github.raw', 'User-Agent': 'briefing-reveil' };
    if (CONFIG.github_token) headers.Authorization = 'Bearer ' + CONFIG.github_token;
    const r = await fetch(URL_DEPOT.replace('%s', nom), { headers, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`GitHub a répondu ${r.status} pour ${nom}`);
    return r.text();
}

async function lireBriefing() {
    return (await telechargerDepot('briefing.txt')).trim();
}

// Le briefing enregistré avec la voix de Pierre (outils/audio.sh), s'il correspond au texte du jour.
// Renvoie { fichier, duree } une fois le MP3 téléchargé, sinon null.
async function audioDuJour(texte) {
    if (!texte || CONFIG.audio === false) return null;
    try {
        const info = JSON.parse(await telechargerDepot('audio.json'));
        if (info.sha256 !== crypto.createHash('sha256').update(texte, 'utf8').digest('hex')) {
            journal('Audio d\'un autre jour : lecture du texte.');
            return null;
        }
        const r = await fetch(`${URL_MP3}?v=${info.sha256.slice(0, 16)}`, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`MP3 : ${r.status}`);
        fs.writeFileSync(chemin('briefing.mp3'), Buffer.from(await r.arrayBuffer()));
        return { fichier: chemin('briefing.mp3'), duree: Number(info.duree) || 180 };
    } catch (e) {
        journal('Pas d\'audio, lecture du texte :', e.message);
        return null;
    }
}

// ---------- Agenda (lu par Tasker, voir TELEPHONE.md section 8) ----------
// Tasker écrit les rendez-vous dans un fichier : « titre|début en ms|journée entière »,
// séparés par « § ». Termux n'a pas accès à l'agenda, Tasker si.

const FICHIER_AGENDA = '/storage/emulated/0/Tasker/agenda.txt';
const FUSEAU = 'Europe/Paris';

const dateDuJour = (ms, fuseau) => new Date(ms).toLocaleDateString('fr-CA', { timeZone: fuseau }); // AAAA-MM-JJ

function heureParlee(ms) {
    const [h, m] = new Date(ms).toLocaleTimeString('fr-FR', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' })
        .split(':').map(Number);
    const heures = h === 0 ? 'minuit' : h === 12 ? 'midi' : `${h} heure${h > 1 ? 's' : ''}`;
    return m ? `${heures} ${m}` : heures;
}

function lireAgenda() {
    const fichier = CONFIG.agenda_fichier || FICHIER_AGENDA;
    let brut;
    try {
        if (dateDuJour(fs.statSync(fichier).mtimeMs, FUSEAU) !== dateDuJour(Date.now(), FUSEAU)) {
            journal('Agenda : fichier pas mis à jour aujourd\'hui, ignoré.');
            return null;
        }
        brut = fs.readFileSync(fichier, 'utf8').trim();
    } catch (e) {
        journal('Agenda illisible (Tasker configuré ? termux-setup-storage fait ?) :', e.message);
        return null;
    }
    const aujourdhui = dateDuJour(Date.now(), FUSEAU);
    // Entrées qui ne sont pas des rendez-vous (numéros de semaine…), réglables dans config.json.
    const aIgnorer = (CONFIG.agenda_ignorer || ['^Semaine \\d+']).map((m) => new RegExp(m, 'i'));
    const vus = new Set();
    const rdv = brut.includes('%rdv') ? [] : brut.split('§').map((ligne) => {
        const morceaux = ligne.trim().split('|');
        const journee = morceaux.pop() === '1';
        const debut = Number(morceaux.pop());
        return { titre: morceaux.join('|').trim() || 'un rendez-vous sans titre', debut, journee };
    }).filter((r) => {
        if (!Number.isFinite(r.debut)) return false;
        if (aIgnorer.some((motif) => motif.test(r.titre))) return false;
        // Les journées entières sont enregistrées à minuit UTC.
        if (dateDuJour(r.debut, r.journee ? 'UTC' : FUSEAU) !== aujourdhui) return false;
        const cle = `${r.titre}|${r.debut}`;
        if (vus.has(cle)) return false;
        vus.add(cle);
        return true;
    }).sort((a, b) => (b.journee - a.journee) || (a.debut - b.debut));

    if (rdv.length === 0) return 'Votre agenda est libre aujourd\'hui.';
    const phrases = rdv.map((r) => (r.journee ? `Toute la journée : ${r.titre}.` : `À ${heureParlee(r.debut)}, ${r.titre}.`));
    const annonce = rdv.length === 1 ? 'Aujourd\'hui, un rendez-vous.' : `Aujourd'hui, vous avez ${rdv.length} rendez-vous.`;
    return [annonce, ...phrases].join(' ');
}

// Découpe un texte en morceaux d'au plus « max » caractères, entre deux phrases si possible.
function decouper(texte, max) {
    const morceaux = [];
    let courant = '';
    for (const phrase of texte.match(/[^.!?]+[.!?]*\s*/g) || [texte]) {
        if ((courant + phrase).length > max && courant) { morceaux.push(courant.trim()); courant = ''; }
        if (phrase.length > max) {
            for (let i = 0; i < phrase.length; i += max) morceaux.push(phrase.slice(i, i + max).trim());
        } else courant += phrase;
    }
    if (courant.trim()) morceaux.push(courant.trim());
    return morceaux.filter(Boolean);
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

// Commande du lecteur de musique de l'Echo (play, pause, next, shuffle…).
function lecteurAlexa(alexa, appareil, commande, valeur) {
    return new Promise((ok) => alexa.sendCommand(appareil.serialNumber, commande, valeur, (err) => {
        if (err) journal(`Lecteur de l'Echo (${commande}) :`, err.message || err);
        ok();
    }));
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

// Envoie plusieurs commandes à l'Echo, exécutées l'une après l'autre.
function sequenceAlexa(alexa, appareil, commandes) {
    const noeuds = commandes.map(([commande, valeur]) => {
        const noeud = alexa.createSequenceNode(commande, valeur, appareil.serialNumber);
        // La bibliothèque met l'allemand par défaut : Alexa prononcerait le français à l'allemande.
        if (noeud.operationPayload && 'locale' in noeud.operationPayload) noeud.operationPayload.locale = 'fr-FR';
        return noeud;
    });
    const sequence = {
        '@type': 'com.amazon.alexa.behaviors.model.Sequence',
        startNode: { '@type': 'com.amazon.alexa.behaviors.model.SerialNode', name: null, nodesToExecute: noeuds },
    };
    return new Promise((ok, ko) =>
        alexa.sendSequenceCommand(appareil.serialNumber, sequence, null, (err, res) => (err ? ko(err) : ok(res))));
}

async function musiqueEcho(alexa, appareil, { titreSeul = false } = {}) {
    const nomEcho = CONFIG.echo_nom.toLowerCase();
    const id = await jouerSpotify((d) => d.name.toLowerCase() === nomEcho).catch((e) => {
        journal('Spotify sur l\'Echo impossible :', e.message);
        return false;
    });
    if (id) return id;
    // L'Echo n'apparaît pas toujours dans Spotify Connect : on demande alors à Alexa.
    // Pour l'introduction, un titre précis tiré au hasard dans la playlist.
    const titre = titreSeul && (CONFIG.spotify_aleatoire || UN_SEUL_TITRE()) ? await titreAuHasard() : null;
    if (titre) {
        journal(`Alexa : « ${titre.nom} », ${titre.artiste}.`);
        // « (feat. …) », « - Remastered 2011 »… gênent la reconnaissance : on les retire.
        const nom = titre.nom.replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '').trim() || titre.nom;
        await commandeAlexa(alexa, appareil, 'textCommand', `mets ${nom} de ${titre.artiste.split(',')[0]} sur spotify`);
        return 'alexa';
    }
    journal('Musique demandée à Alexa.');
    await commandeAlexa(alexa, appareil, 'textCommand', `mets ${CONFIG.playlist_nom_alexa} sur spotify${CONFIG.spotify_aleatoire ? ' en mode aléatoire' : ''}`);
    if (CONFIG.spotify_aleatoire) {
        // Alexa démarre souvent par le premier titre : on active l'aléatoire sur le lecteur
        // de l'Echo, puis on passe au titre suivant, tiré au hasard.
        await attendre(5000);
        await lecteurAlexa(alexa, appareil, 'shuffle', true);
        await attendre(1000);
        await lecteurAlexa(alexa, appareil, 'next');
        journal('Alexa : lecture aléatoire, titre suivant.');
    }
    return null;
}

async function surEcho(alexa, appareil, texte, agenda, audio) {
    journal('Lecture sur l\'Echo.');
    // Musique en fond : le titre continue pendant la voix (Alexa baisse la musique quand elle parle).
    // La voix est alors celle d'Alexa : la skill (voix de Pierre) couperait la musique.
    const fond = CONFIG.musique_fond_echo !== false && !!texte && INTRO_MS() > 0;
    ecrireJson('etat.json', { mode: 'echo', fond, etape: 0 });
    await notifier('l\'Echo');
    const volumes = VOLUMES.echo();
    const depart = INTRO_MS() > 0 ? Math.min(CONFIG.volume_depart ?? 10, volumes.musique) : volumes.musique;
    const reglerEcho = (v) => commandeAlexa(alexa, appareil, 'volume', v).catch((e) => journal('Volume de l\'Echo :', e.message));
    await reglerEcho(depart);

    // Coupe la voix en cours sur l'Echo ; en mode musique de fond, le titre repart aussitôt.
    let idSpotify = null;
    const couperVoixEcho = async () => {
        await commandeAlexa(alexa, appareil, 'deviceStop').catch(() => {});
        if (!fond) return;
        await attendre(800);
        if (idSpotify === 'alexa') await lecteurAlexa(alexa, appareil, 'play').catch(() => {});
        else if (idSpotify) await reprendreSpotify(idSpotify);
    };
    // Fait lire un texte par Alexa, par lots de quelques phrases, en surveillant les commandes.
    const dire = async (txt, courante, avant = []) => {
        const morceaux = decouper(txt, 240);
        for (let i = 0; i < morceaux.length; i += 3) {
            const lot = morceaux.slice(i, i + 3);
            await sequenceAlexa(alexa, appareil, [...(i === 0 ? avant : []), ...lot.map((m) => ['speak', m])]);
            const duree = (lot.join(' ').length / CARACTERES_PAR_SECONDE) * 1.05 + 1.5;
            const s = await patienter(duree * 1000, courante);
            if (s !== null) {
                await couperVoixEcho();
                return s;
            }
        }
        return null;
    };

    // 1. Musique d'introduction, volume progressif.
    let etape = ETAPES.agenda;
    if (INTRO_MS() > 0) {
        idSpotify = await musiqueEcho(alexa, appareil, { titreSeul: true });
        ecrireJson('etat.json', { ...lireJson('etat.json', {}), spotify: idSpotify });
        // Au lancement, Spotify remet l'Echo au volume de la veille (fin de montée) :
        // on redescend au volume de départ dès que la musique a démarré.
        await attendre(2000);
        await reglerEcho(depart);
        etape = (await introduction(reglerEcho, volumes.musique)) ?? ETAPES.agenda;
        if (etape === ETAPES.musique) return;
        if (!fond) {
            if (idSpotify === 'alexa') await lecteurAlexa(alexa, appareil, 'pause');
            else if (idSpotify) await pauseSpotify(idSpotify);
            else await commandeAlexa(alexa, appareil, 'deviceStop').catch(() => {});
            await attendre(1000);
        }
    }

    // 2. Bonjour et agenda.
    const changerVolume = volumes.voix !== volumes.musique ? [['volume', volumes.voix]] : [];
    let volumeVoix = false;
    if (etape === ETAPES.agenda) {
        etapeEnCours(ETAPES.agenda);
        etape = (await dire(agenda ? `Bonjour. ${agenda}` : 'Bonjour.', ETAPES.agenda, changerVolume)) ?? ETAPES.infos;
        volumeVoix = true;
    }

    // 3. Les infos.
    if (etape === ETAPES.infos) {
        etapeEnCours(ETAPES.infos);
        const avant = volumeVoix ? [] : changerVolume;
        if (fond) {
            journal('Briefing lu par Alexa, la musique continue en fond.');
            await dire(texte, ETAPES.infos, avant);
        } else {
            await sequenceAlexa(alexa, appareil, [...avant, ['textCommand', `ouvre ${CONFIG.nom_skill || 'point de brest'}`]]);
            const briefing = audio ? audio.duree + 3 : (texte ? texte.length : 0) / CARACTERES_PAR_SECONDE;
            if (await patienter((Math.ceil(briefing) + 10) * 1000, ETAPES.infos) !== null) await couperVoixEcho();
        }
    }
    verifierArret();

    // 4. La musique (qui a continué en fond, ou qui reprend).
    etapeEnCours(ETAPES.musique);
    if (changerVolume.length) await reglerEcho(volumes.musique);
    if (fond) return;
    if (idSpotify === 'alexa') await lecteurAlexa(alexa, appareil, 'play');
    else if (!(idSpotify && await reprendreSpotify(idSpotify)) && !UN_SEUL_TITRE()) await musiqueEcho(alexa, appareil);
}

// ---------- Spotify (API Web officielle, Premium) ----------

// Connexion PKCE : seul le Client ID est nécessaire, pas de Client secret.
async function spotifyJetonDemande(parametres) {
    const r = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CONFIG.spotify_client_id, ...parametres }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error('jeton Spotify refusé : ' + JSON.stringify(j));
    if (j.refresh_token) ecrireJson('spotify-jeton.json', { refresh_token: j.refresh_token });
    return j.access_token;
}

async function spotifyJeton() {
    const enregistre = lireJson('spotify-jeton.json', null);
    if (!enregistre) throw new Error('pas encore connecté à Spotify : lancer « node reveil.js spotify-connexion »');
    return spotifyJetonDemande({ grant_type: 'refresh_token', refresh_token: enregistre.refresh_token });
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
// Renvoie l'identifiant Spotify de l'appareil, ou false si aucun ne convient.
async function jouerSpotify(convient) {
    const jeton = await spotifyJeton();
    const { devices } = await spotify(jeton, 'GET', '/me/player/devices');
    const appareil = devices.find(convient);
    if (!appareil) return false;
    const id = encodeURIComponent(appareil.id);
    const corps = { context_uri: CONFIG.spotify_playlist };
    // Spotify commence toujours par le premier titre, même en aléatoire : on démarre la playlist
    // sur un titre tiré au hasard dans sa liste (l'Echo affiche alors le bon titre).
    const titre = CONFIG.spotify_aleatoire || UN_SEUL_TITRE() ? await titreAuHasard(jeton) : null;
    const total = titre ? titre.total : 0;
    if (titre && UN_SEUL_TITRE()) {
        // Un seul titre pour le réveil : il joue jusqu'à sa fin, puis plus rien.
        await spotify(jeton, 'PUT', `/me/player/repeat?state=off&device_id=${id}`).catch(() => {});
        await spotify(jeton, 'PUT', `/me/player/play?device_id=${id}`, { uris: [titre.uri] });
        journal(`Spotify joue sur « ${appareil.name} » : « ${titre.nom} », ${titre.artiste} (tiré parmi ${total}).`);
        return id;
    }
    if (TITRES_LIKES()) {
        // Pas de playlist à lancer : une sélection de titres likés, mélangée, à partir du titre tiré.
        const titres = await titresPlaylist(jeton).catch(() => []);
        if (!titres.length) throw new Error('titres likés illisibles (refaire « node reveil.js spotify-connexion »)');
        const melange = [...titres].sort(() => Math.random() - 0.5).slice(0, 100);
        if (titre) melange.unshift(titre);
        await spotify(jeton, 'PUT', `/me/player/play?device_id=${id}`, { uris: [...new Set(melange.map((t) => t.uri))] });
        journal(`Spotify joue sur « ${appareil.name} » : titres likés${titre ? `, en commençant par « ${titre.nom} »` : ''}.`);
        return id;
    }
    if (titre) corps.offset = { uri: titre.uri };
    if (CONFIG.spotify_aleatoire) await spotify(jeton, 'PUT', `/me/player/shuffle?state=true&device_id=${id}`).catch(() => {});
    await spotify(jeton, 'PUT', `/me/player/play?device_id=${id}`, corps);
    if (CONFIG.spotify_aleatoire) {
        // L'appareil met quelques secondes à démarrer : avant, « aléatoire » et « suivant » sont ignorés.
        const premier = await attendreLecture(jeton, appareil.id);
        await spotify(jeton, 'PUT', `/me/player/shuffle?state=true&device_id=${id}`).catch(() => {});
        // Nombre de titres inconnu (playlist faite par Spotify) : on saute au titre suivant, tiré au hasard.
        if (!total) {
            await spotify(jeton, 'POST', `/me/player/next?device_id=${id}`).catch((e) => journal('Titre suivant :', e.message));
            const suivant = await attendreLecture(jeton, appareil.id, premier);
            journal(`Spotify : « ${premier || '?'} » puis « ${suivant || '?'} ».`);
        }
    }
    journal(`Spotify joue sur « ${appareil.name} »${titre ? ` : « ${titre.nom} », ${titre.artiste} (tiré parmi ${total})` : ''}.`);
    return id;
}

// Attend (8 secondes au plus) que l'appareil joue, et un titre différent de « autreQue ».
// Renvoie le nom du titre en cours.
async function attendreLecture(jeton, idAppareil, autreQue) {
    let titre = null;
    for (let i = 0; i < 16; i++) {
        await attendre(500);
        const etat = await spotify(jeton, 'GET', '/me/player').catch(() => null);
        titre = etat && etat.item ? etat.item.name : null;
        if (etat && etat.is_playing && etat.device && etat.device.id === idAppareil && titre && titre !== autreQue) return titre;
    }
    return titre;
}

// Liste des titres de la playlist (gardée une journée dans titres.json). Il faut l'autorisation
// « playlist-read-private » : refaire « node reveil.js spotify-connexion » si elle manque.
// Les playlists faites par Spotify (37i9dQZF…) restent illisibles pour les applications.
// « spotify_playlist » peut aussi valoir « likes » : vos titres likés (« Titres likés »).
const TITRES_LIKES = () => /^(likes?|titres? lik[eé]s?|spotify:collection|spotify:user:[^:]+:collection)$/i.test(String(CONFIG.spotify_playlist).trim());

async function titresPlaylist(jeton) {
    const idPlaylist = TITRES_LIKES() ? 'likes' : String(CONFIG.spotify_playlist).split(':').pop();
    const cache = lireJson('titres.json', null);
    if (cache && cache.playlist === idPlaylist && cache.titres.length && Date.now() - cache.date < 24 * 3600 * 1000) return cache.titres;
    const titres = [];
    let route = TITRES_LIKES()
        ? '/me/tracks?limit=50'
        : `/playlists/${idPlaylist}/tracks?limit=100&fields=next,items(track(uri,name,is_local,artists(name)))`;
    while (route && titres.length < 2000) {
        const page = await spotify(jeton, 'GET', route);
        for (const { track } of page.items || []) {
            if (track && track.uri && !track.is_local) {
                titres.push({ uri: track.uri, nom: track.name, artiste: (track.artists || []).map((a) => a.name).join(', ') });
            }
        }
        route = page.next ? page.next.replace('https://api.spotify.com/v1', '') : null;
    }
    if (titres.length) ecrireJson('titres.json', { playlist: idPlaylist, date: Date.now(), titres });
    return titres;
}

// Un seul titre de la playlist au réveil (musique_unique), ou toute la playlist.
const UN_SEUL_TITRE = () => CONFIG.musique_unique !== false;

async function titreAuHasard(jeton) {
    try {
        const titres = await titresPlaylist(jeton || await spotifyJeton());
        if (!titres.length) {
            journal('Liste des titres illisible : Spotify la renvoie vide (playlist faite par Spotify ? utiliser une playlist créée par vous).');
            return null;
        }
        return { ...titres[crypto.randomInt(titres.length)], total: titres.length };
    } catch (e) {
        journal('Liste des titres illisible (refaire « node reveil.js spotify-connexion », ou playlist faite par Spotify) :', e.message.slice(0, 90));
        return null;
    }
}

async function pauseSpotify(id) {
    await spotify(await spotifyJeton(), 'PUT', `/me/player/pause?device_id=${id}`)
        .catch((e) => journal('Pause Spotify :', e.message));
}

// Reprend la playlist là où l'introduction s'était arrêtée.
async function reprendreSpotify(id) {
    try {
        await spotify(await spotifyJeton(), 'PUT', `/me/player/play?device_id=${id}`);
        journal('Spotify reprend.');
        return true;
    } catch (e) {
        journal('Reprise Spotify :', e.message);
        return false;
    }
}

// Volumes, de 0 à 100 : musique, puis voix (agenda et briefing). La voix reprend
// le volume de la musique si elle n'a pas son propre réglage.
const VOLUMES = {
    echo: () => ({ musique: CONFIG.volume_echo ?? 30, voix: CONFIG.volume_voix_echo ?? CONFIG.volume_echo ?? 30 }),
    telephone: () => ({ musique: CONFIG.volume_telephone ?? 40, voix: CONFIG.volume_voix_telephone ?? CONFIG.volume_telephone ?? 40 }),
};

const INTRO_MS = () => (CONFIG.intro_secondes ?? 70) * 1000;

// Musique d'introduction. Renvoie l'étape demandée depuis le téléphone pendant ce temps
// (le volume passe alors directement au niveau final), sinon null.
async function introduction(reglerVolume, cible) {
    // Volume progressif : de volume_depart jusqu'au volume de la musique, atteint aux deux tiers,
    // en suivant la courbe : de 10 à 30 en 47 s, un cran (1 sur 100) toutes les 2 s environ.
    const depart = Math.min(CONFIG.volume_depart ?? 10, cible);
    const debut = Date.now();
    const fin = debut + INTRO_MS();
    const montee = INTRO_MS() * 2 / 3;
    let dernier = depart;
    let prochainPalier = 0;
    while (Date.now() < fin) {
        verifierArret();
        const s = saut(ETAPES.intro);
        if (s !== null) {
            await reglerVolume(cible);
            return s;
        }
        if (Date.now() >= prochainPalier && dernier < cible) {
            const v = Math.round(depart + (cible - depart) * Math.min(1, (Date.now() - debut) / montee));
            if (v > dernier) {
                await reglerVolume(v);
                dernier = v;
            }
            prochainPalier = Date.now() + 500;
        }
        await attendre(500);
    }
    if (dernier !== cible) await reglerVolume(cible);
    return null;
}

// ---------- Téléphone ----------

// Lance termux-tts-speak dans son propre groupe de processus et note son numéro
// dans voix.pid, pour que les boutons puissent couper la voix (et elle seule).
function parler(args) {
    return processusCoupable('termux-tts-speak', args);
}

// Lance une commande coupable par les boutons de la notification (numéro noté dans voix.pid).
function processusCoupable(commande, args) {
    return new Promise((ok, ko) => {
        const voix = spawn(commande, args, { detached: true, stdio: 'ignore' });
        fs.writeFileSync(chemin('voix.pid'), String(voix.pid));
        voix.on('error', ko);
        voix.on('exit', (code, signal) => {
            baisser('voix.pid');
            if (code === 0 || signal) ok(); // signal : coupée par un bouton
            else ko(new Error(`${commande} a échoué (code ${code})`));
        });
    });
}

// Joue le MP3 sur le téléphone et attend la fin. Renvoie l'étape demandée si on l'a coupé, sinon null.
async function jouerSurTelephone(fichier, courante) {
    await lancer('termux-media-player', ['play', fichier]);
    await attendre(1500);
    for (;;) {
        verifierArret();
        const s = saut(courante);
        if (s !== null) {
            await lancer('termux-media-player', ['stop']).catch(() => {});
            return s;
        }
        const etat = await lancer('termux-media-player', ['info']).catch(() => '');
        if (!/Playing/i.test(etat)) return saut(courante);
        await attendre(1000);
    }
}

function couperVoix() {
    lancer('termux-media-player', ['stop']).catch(() => {});
    const pid = Number(lireJson('voix.pid', 0));
    if (!pid) return;
    try { process.kill(-pid, 'SIGTERM'); } catch { /* déjà terminée */ }
}

// Lit le texte paragraphe par paragraphe : une pause naturelle entre chaque,
// et les commandes coupent la voix aussitôt. Renvoie l'étape demandée, sinon null.
async function direSurTelephone(texte, courante, flux = 'MUSIC') {
    const args = ['-l', 'fr', '-n', 'FR', '-s', flux, '-r', String(CONFIG.debit_voix ?? 0.95)];
    if (CONFIG.voix_moteur) args.push('-e', CONFIG.voix_moteur);
    if (CONFIG.voix_hauteur) args.push('-p', String(CONFIG.voix_hauteur));
    for (const paragraphe of texte.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)) {
        verifierArret();
        const s = saut(courante);
        if (s !== null) return s;
        await parler([...args, paragraphe]);
    }
    return saut(courante); // une commande a pu couper le dernier paragraphe
}

// Spotify n'apparaît comme appareil qu'une fois l'application ouverte.
async function musiqueTelephone() {
    const lien = TITRES_LIKES() ? 'spotify:collection:tracks' : CONFIG.spotify_playlist;
    await lancer('am', ['start', '-a', 'android.intent.action.VIEW', '-d', lien]).catch(() => {});
    for (let essai = 0; essai < 5; essai++) {
        await attendre(3000);
        try {
            const id = await jouerSpotify((d) => d.type === 'Smartphone');
            if (id) return id;
        } catch (e) {
            journal('Spotify sur le téléphone :', e.message);
            return null; // compte non connecté ou refus : inutile d'insister
        }
    }
    journal('Le téléphone n\'est pas apparu dans Spotify : la playlist est seulement ouverte.');
    return null;
}

// Volume « média » du téléphone, en pourcentage (Android compte en crans, souvent 15).
async function volumeTelephone(pourcentage, canal = 'music') {
    try {
        const flux = JSON.parse(await lancer('termux-volume', [])).find((f) => f.stream === canal);
        const cran = Math.round((pourcentage / 100) * (flux ? flux.max_volume : 15));
        await lancer('termux-volume', [canal, String(cran)]);
    } catch (e) {
        journal('Volume du téléphone non réglé :', e.message);
    }
}

const commandePresente = (nom) => lancer('sh', ['-c', `command -v ${nom}`]).then(() => true, () => false);

async function surTelephone(texte, agenda, audio) {
    journal('Lecture sur le téléphone.');
    ecrireJson('etat.json', { mode: 'telephone', etape: 0 });
    await notifier('le téléphone');
    const volumes = VOLUMES.telephone();
    await volumeTelephone(INTRO_MS() > 0 ? Math.min(CONFIG.volume_depart ?? 10, volumes.musique) : volumes.musique);

    // 1. Musique d'introduction, volume progressif.
    let idSpotify = null;
    let etape = ETAPES.agenda;
    if (INTRO_MS() > 0) {
        idSpotify = await musiqueTelephone();
        etape = (await introduction((v) => volumeTelephone(v), volumes.musique)) ?? ETAPES.agenda;
        if (etape === ETAPES.musique) return;
    }

    const accueil = agenda ? `Bonjour. ${agenda}` : 'Bonjour.';
    const briefing = texte || 'Le briefing de ce matin n\'a pas pu être récupéré.';
    // Musique en fond : Spotify continue, plus bas, et la voix passe par le canal « alarme »,
    // qui a son propre volume. Il faut le lecteur play-audio (pkg install play-audio).
    const fond = idSpotify && CONFIG.musique_fond !== false && (!audio || await commandePresente('play-audio'));
    if (fond) {
        await volumeTelephone(CONFIG.volume_fond_telephone ?? 15);
        await volumeTelephone(volumes.voix, 'alarm');
    } else {
        if (idSpotify) await pauseSpotify(idSpotify);
        await attendre(800);
        await volumeTelephone(volumes.voix);
    }
    const flux = fond ? 'ALARM' : 'MUSIC';

    // 2. Bonjour et agenda.
    if (etape === ETAPES.agenda) {
        etapeEnCours(ETAPES.agenda);
        etape = (await direSurTelephone(accueil, ETAPES.agenda, flux)) ?? ETAPES.infos;
    }

    // 3. Les infos.
    if (etape === ETAPES.infos) {
        etapeEnCours(ETAPES.infos);
        if (audio && fond) {
            await processusCoupable('play-audio', ['-s', 'alarm', audio.fichier]);
            saut(ETAPES.infos);
        } else if (audio) {
            await jouerSurTelephone(audio.fichier, ETAPES.infos);
        } else {
            await direSurTelephone(briefing, ETAPES.infos, flux);
        }
    }
    verifierArret();

    // 4. La musique (qui a continué plus bas, ou qui reprend).
    etapeEnCours(ETAPES.musique);
    await volumeTelephone(volumes.musique);
    if (fond) return;
    if (!(idSpotify && await reprendreSpotify(idSpotify)) && !UN_SEUL_TITRE()) await musiqueTelephone();
}

// ---------- Scénarios ----------

async function reveil(options = {}) {
    baisser(DRAPEAU_ARRET);
    baisser(DRAPEAU_SAUT);
    journal('Début du réveil.');
    // Si Android ou Termux arrête le script, la raison est notée dans journal.log.
    for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) {
        process.on(signal, () => {
            journal(`Réveil interrompu par le système (${signal}) : voir TELEPHONE.md, « La routine se coupe ».`);
            fermerMenu();
            baisser('etat.json');
            process.exit(1);
        });
    }
    try {
        await deroulerReveil(options);
        journal('Fin du réveil.');
    } catch (e) {
        if (!(e instanceof Arret)) throw e;
        journal('Arrêté depuis le téléphone.');
    } finally {
        fermerMenu();
        await retirerNotification();
        baisser('etat.json');
        baisser(DRAPEAU_ARRET);
        baisser(DRAPEAU_SAUT);
    }
}

async function deroulerReveil({ forcer } = {}) {
    const texte = await lireBriefing().catch((e) => {
        journal('Briefing indisponible :', e.message);
        return null;
    });
    const agenda = CONFIG.agenda === false ? null : lireAgenda();
    const audio = await audioDuJour(texte);

    if (forcer !== 'telephone' && (forcer === 'echo' || await wifiMaison())) {
        try {
            const alexa = await avecDelai(connecterAlexa(), 45000, 'connexion à Amazon');
            const appareil = await echoDisponible(alexa);
            if (appareil) {
                await surEcho(alexa, appareil, texte, agenda, audio);
                return;
            }
        } catch (e) {
            if (e instanceof Arret) throw e;
            journal('Echo inutilisable, repli sur le téléphone :', e.message);
        }
    }
    await surTelephone(texte, agenda, audio);
}

// « Arrêter » : coupe tout, voix et musique, sur l'Echo comme sur le téléphone.
async function arreter() {
    lever(DRAPEAU_ARRET);
    couperVoix();
    if (lireJson('etat.json', {}).mode === 'echo') {
        try {
            const alexa = await avecDelai(connecterAlexa(), 30000, 'connexion à Amazon');
            const appareil = alexa.find(CONFIG.echo_nom);
            if (appareil) await commandeAlexa(alexa, appareil, 'deviceStop');
        } catch (e) {
            journal('Arrêt de l\'Echo impossible (dire « Alexa, stop ») :', e.message);
        }
    }
    await spotifyJeton().then((j) => spotify(j, 'PUT', '/me/player/pause')).catch(() => {});
    await retirerNotification();
}

// Aller à une étape plus loin : agenda (passer l'introduction), infos ou musique.
// Le réveil en cours s'en charge ; sur le téléphone, la voix en cours est coupée tout de suite.
async function aller(nom) {
    const cible = ETAPES[nom];
    if (!cible) throw new Error('étape inconnue : choisir agenda, infos ou musique');
    const etat = lireJson('etat.json', null);
    if (!etat) return console.log('Aucun réveil en cours.');
    if (cible <= (etat.etape ?? 0)) return console.log(`Déjà à l'étape « ${NOMS_ETAPES[etat.etape]} ».`);
    fs.writeFileSync(chemin(DRAPEAU_SAUT), String(cible));
    if (etat.mode === 'telephone') couperVoix();
}

// La fenêtre de choix, comme l'écran d'une alarme. Elle revient après chaque choix
// tant que le réveil n'est pas arrivé à la musique ; « Fermer » ou retour : elle disparaît.
const CHOIX_MENU = [
    ['Passer l\'introduction', () => aller('agenda'), ETAPES.agenda],
    ['Aller directement aux infos', () => aller('infos'), ETAPES.infos],
    ['Passer à la musique', () => aller('musique'), ETAPES.musique],
    ['Tout arrêter', arreter, 99],
    ['Fermer ce menu', null, 99],
];

async function menu() {
    for (;;) {
        const etat = lireJson('etat.json', null);
        if (!etat || (etat.etape ?? 0) >= ETAPES.musique) return;
        const choix = CHOIX_MENU.filter((c) => c[2] > (etat.etape ?? 0));
        const sortie = await lancer('termux-dialog', ['sheet', '-t', 'Point du matin', '-v', choix.map((c) => c[0]).join(',')]);
        let reponse;
        try { reponse = JSON.parse(sortie); } catch { return; }
        const retenu = reponse.text ? choix.find((c) => c[0] === reponse.text) : choix[reponse.index];
        if (reponse.code !== 0 || !retenu || !retenu[1]) return;
        await retenu[1]();
        if (retenu[2] >= ETAPES.musique) return;
        await attendre(1500);
    }
}

async function echoConnexion() {
    await connecterAlexa({ connexion: true });
    console.log('Connexion à Amazon réussie, cookie enregistré dans alexa-cookie.json.');
}

function spotifyConnexion() {
    const portee = 'user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative user-library-read';
    const verificateur = crypto.randomBytes(48).toString('base64url');
    const defi = crypto.createHash('sha256').update(verificateur).digest('base64url');
    const url = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
        response_type: 'code', client_id: CONFIG.spotify_client_id, scope: portee, redirect_uri: SPOTIFY_REDIRECTION,
        code_challenge_method: 'S256', code_challenge: defi,
    });
    return new Promise((ok, ko) => {
        const serveur = http.createServer(async (req, res) => {
            const code = new URL(req.url, SPOTIFY_REDIRECTION).searchParams.get('code');
            if (!code) { res.end('En attente...'); return; }
            try {
                await spotifyJetonDemande({
                    grant_type: 'authorization_code', code, redirect_uri: SPOTIFY_REDIRECTION, code_verifier: verificateur,
                });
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
    'menu': menu,
    'aller': () => aller(process.argv[3]),
    'passer': () => aller('musique'),
    'stop': arreter,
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

# Skill Alexa « point de brest » (hébergée par Alexa, Python).
# À l'ouverture, joue le briefing du jour enregistré avec la voix de Pierre (briefing.mp3,
# branche claude/briefing). Si ce fichier ne correspond pas au texte du jour, lit le texte.
import hashlib
import json
import logging
import urllib.request
from xml.sax.saxutils import escape

from ask_sdk_core.skill_builder import SkillBuilder
from ask_sdk_core.dispatch_components import AbstractRequestHandler, AbstractExceptionHandler
from ask_sdk_core.utils import is_request_type, is_intent_name
from ask_sdk_model.interfaces.audioplayer import (
    AudioItem, AudioItemMetadata, PlayBehavior, PlayDirective, StopDirective, Stream)

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

# Dépôt public : laisser GITHUB_TOKEN vide.
# Dépôt privé : coller ici un jeton GitHub « fine-grained » en lecture seule (Contents: Read-only).
GITHUB_TOKEN = ""
URL = "https://api.github.com/repos/Briidyptzl/briefing/contents/{}?ref=claude/briefing"
URL_MP3 = "https://raw.githubusercontent.com/Briidyptzl/briefing/claude/briefing/briefing.mp3"
MAX_CARACTERES = 7500  # limite Alexa : 8 000 caractères de parole par réponse

# Voix si le MP3 manque : "" = voix d'Alexa. Autres voix françaises : "Lea", "Celine", "Mathieu".
VOIX = "Mathieu"
DEBIT = "95%"  # un peu plus lent que la normale, plus posé au réveil ("100%" = normal)


def telecharger(nom):
    headers = {"Accept": "application/vnd.github.raw", "User-Agent": "briefing-alexa"}
    if GITHUB_TOKEN:
        headers["Authorization"] = "Bearer " + GITHUB_TOKEN
    req = urllib.request.Request(URL.format(nom), headers=headers)
    with urllib.request.urlopen(req, timeout=4) as r:
        return r.read().decode("utf-8")


def lire_briefing():
    return telecharger("briefing.txt").strip()


def url_audio_du_jour(texte):
    """L'adresse du MP3 s'il a été fait à partir de ce texte, sinon None."""
    try:
        info = json.loads(telecharger("audio.json"))
    except Exception as e:  # pas encore d'audio, réseau
        logger.info("Pas d'audio : %s", e)
        return None
    empreinte = hashlib.sha256(texte.encode("utf-8")).hexdigest()
    if info.get("sha256") != empreinte:
        logger.info("Audio d'un autre jour : lecture du texte.")
        return None
    return URL_MP3 + "?v=" + empreinte[:16]  # change chaque jour : pas de cache périmé


def en_ssml(texte):
    # Une pause entre les paragraphes, le reste lu tel quel.
    paragraphes = [escape(p.strip()) for p in texte[:MAX_CARACTERES].split("\n\n") if p.strip()]
    corps = '<prosody rate="%s">%s</prosody>' % (DEBIT, '<break time="900ms"/>'.join(paragraphes))
    if VOIX:
        corps = '<voice name="%s">%s</voice>' % (VOIX, corps)
    return "<speak>" + corps + "</speak>"


def jouer(response_builder, url, depart_ms=0):
    # Le jeton est l'adresse elle-même : elle sert à reprendre après une pause.
    flux = Stream(token=url, url=url, offset_in_milliseconds=depart_ms)
    element = AudioItem(stream=flux, metadata=AudioItemMetadata(title="Point du matin", subtitle="Brest"))
    return response_builder.add_directive(
        PlayDirective(play_behavior=PlayBehavior.REPLACE_ALL, audio_item=element)
    ).set_should_end_session(True).response


class LaunchHandler(AbstractRequestHandler):
    def can_handle(self, handler_input):
        return (is_request_type("LaunchRequest")(handler_input)
                or is_intent_name("LireBriefingIntent")(handler_input)
                or is_intent_name("AMAZON.FallbackIntent")(handler_input)
                or is_intent_name("AMAZON.StartOverIntent")(handler_input))

    def handle(self, handler_input):
        rb = handler_input.response_builder
        try:
            texte = lire_briefing()
        except Exception as e:  # réseau, jeton, fichier absent
            logger.error("Lecture du briefing impossible : %s", e)
            return rb.speak("Le briefing de ce matin n'a pas pu être récupéré.").set_should_end_session(True).response
        url = url_audio_du_jour(texte)
        if url:
            return jouer(rb, url)
        return rb.speak(en_ssml(texte)).set_should_end_session(True).response


class PauseHandler(AbstractRequestHandler):
    # « Alexa, stop » ou « Alexa, pause » pendant l'écoute.
    def can_handle(self, handler_input):
        return (is_intent_name("AMAZON.PauseIntent")(handler_input)
                or is_intent_name("AMAZON.StopIntent")(handler_input)
                or is_intent_name("AMAZON.CancelIntent")(handler_input))

    def handle(self, handler_input):
        return handler_input.response_builder.add_directive(StopDirective()).set_should_end_session(True).response


class RepriseHandler(AbstractRequestHandler):
    # « Alexa, reprends » : repart là où l'écoute s'était arrêtée.
    def can_handle(self, handler_input):
        return is_intent_name("AMAZON.ResumeIntent")(handler_input)

    def handle(self, handler_input):
        lecteur = handler_input.request_envelope.context.audio_player
        if lecteur and lecteur.token:
            return jouer(handler_input.response_builder, lecteur.token, lecteur.offset_in_milliseconds or 0)
        return LaunchHandler().handle(handler_input)


class AideHandler(AbstractRequestHandler):
    def can_handle(self, handler_input):
        return (is_intent_name("AMAZON.HelpIntent")(handler_input)
                or is_intent_name("AMAZON.NavigateHomeIntent")(handler_input))

    def handle(self, handler_input):
        return handler_input.response_builder.speak(
            "Dites : Alexa, ouvre point de brest.").set_should_end_session(True).response


class EvenementsLecteurHandler(AbstractRequestHandler):
    # Alexa prévient la skill du déroulement de l'écoute : rien à répondre.
    def can_handle(self, handler_input):
        type_requete = handler_input.request_envelope.request.object_type or ""
        return type_requete.startswith("AudioPlayer.") or type_requete.startswith("PlaybackController.")

    def handle(self, handler_input):
        return handler_input.response_builder.response


class SessionEndedHandler(AbstractRequestHandler):
    def can_handle(self, handler_input):
        return is_request_type("SessionEndedRequest")(handler_input)

    def handle(self, handler_input):
        return handler_input.response_builder.response


class ErreurHandler(AbstractExceptionHandler):
    def can_handle(self, handler_input, exception):
        return True

    def handle(self, handler_input, exception):
        logger.error(exception, exc_info=True)
        type_requete = handler_input.request_envelope.request.object_type or ""
        if type_requete.startswith("AudioPlayer.") or type_requete.startswith("PlaybackController."):
            return handler_input.response_builder.response  # ces requêtes n'acceptent pas de parole
        return handler_input.response_builder.speak("Désolé, une erreur est survenue.").response


sb = SkillBuilder()
sb.add_request_handler(LaunchHandler())
sb.add_request_handler(PauseHandler())
sb.add_request_handler(RepriseHandler())
sb.add_request_handler(AideHandler())
sb.add_request_handler(EvenementsLecteurHandler())
sb.add_request_handler(SessionEndedHandler())
sb.add_exception_handler(ErreurHandler())

lambda_handler = sb.lambda_handler()

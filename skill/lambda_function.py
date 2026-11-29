# Skill Alexa « point de brest » (hébergée par Alexa, Python).
# À l'ouverture, télécharge briefing.txt (branche claude/briefing) et le fait lire par l'Echo.
import json
import logging
import urllib.request
from xml.sax.saxutils import escape

from ask_sdk_core.skill_builder import SkillBuilder
from ask_sdk_core.dispatch_components import AbstractRequestHandler, AbstractExceptionHandler
from ask_sdk_core.utils import is_request_type, is_intent_name

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)

# Dépôt public : laisser GITHUB_TOKEN vide.
# Dépôt privé : coller ici un jeton GitHub « fine-grained » en lecture seule (Contents: Read-only).
GITHUB_TOKEN = ""
URL = "https://api.github.com/repos/Briidyptzl/briefing/contents/briefing.txt?ref=claude/briefing"
MAX_CARACTERES = 7500  # limite Alexa : 8 000 caractères de parole par réponse

# Voix : "" = voix d'Alexa. Autres voix françaises possibles : "Lea", "Celine", "Mathieu".
VOIX = "Mathieu"
DEBIT = "95%"  # un peu plus lent que la normale, plus posé au réveil ("100%" = normal)


def lire_briefing():
    headers = {"Accept": "application/vnd.github.raw", "User-Agent": "briefing-alexa"}
    if GITHUB_TOKEN:
        headers["Authorization"] = "Bearer " + GITHUB_TOKEN
    req = urllib.request.Request(URL, headers=headers)
    with urllib.request.urlopen(req, timeout=6) as r:
        texte = r.read().decode("utf-8").strip()
    return texte[:MAX_CARACTERES]


def en_ssml(texte):
    # Une pause entre les paragraphes, le reste lu tel quel.
    paragraphes = [escape(p.strip()) for p in texte.split("\n\n") if p.strip()]
    corps = '<prosody rate="%s">%s</prosody>' % (DEBIT, '<break time="900ms"/>'.join(paragraphes))
    if VOIX:
        corps = '<voice name="%s">%s</voice>' % (VOIX, corps)
    return "<speak>" + corps + "</speak>"


class LaunchHandler(AbstractRequestHandler):
    def can_handle(self, handler_input):
        return (is_request_type("LaunchRequest")(handler_input)
                or is_intent_name("AMAZON.FallbackIntent")(handler_input))

    def handle(self, handler_input):
        try:
            parole = en_ssml(lire_briefing())
        except Exception as e:  # réseau, jeton, fichier absent
            logger.error("Lecture du briefing impossible : %s", e)
            parole = "<speak>Le briefing de ce matin n'a pas pu être récupéré.</speak>"
        return handler_input.response_builder.speak(parole).set_should_end_session(True).response


class StopHandler(AbstractRequestHandler):
    def can_handle(self, handler_input):
        return (is_intent_name("AMAZON.StopIntent")(handler_input)
                or is_intent_name("AMAZON.CancelIntent")(handler_input)
                or is_intent_name("AMAZON.HelpIntent")(handler_input)
                or is_intent_name("AMAZON.NavigateHomeIntent")(handler_input))

    def handle(self, handler_input):
        return handler_input.response_builder.speak("D'accord.").set_should_end_session(True).response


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
        return handler_input.response_builder.speak("Désolé, une erreur est survenue.").response


sb = SkillBuilder()
sb.add_request_handler(LaunchHandler())
sb.add_request_handler(StopHandler())
sb.add_request_handler(SessionEndedHandler())
sb.add_exception_handler(ErreurHandler())

lambda_handler = sb.lambda_handler()

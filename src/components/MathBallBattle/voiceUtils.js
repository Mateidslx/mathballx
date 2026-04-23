/**
 * Voice Utilities for Viral Video Generation
 * Handles male voice-over synthesis and automated scripts.
 */

export const speak = (text, lang = 'fr-FR') => {
    if (!window.speechSynthesis) return;

    // Cancel existing speech
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.95; // Slightly slower for clarity
    utterance.pitch = 0.9; // Lower pitch for more 'male' sound

    // Try to find a specific male voice
    const voices = window.speechSynthesis.getVoices();
    const maleVoices = voices.filter(v =>
        (v.name.toLowerCase().includes('male') || v.name.toLowerCase().includes('thomas') || v.name.toLowerCase().includes('paul'))
        && v.lang.startsWith(lang.split('-')[0])
    );

    if (maleVoices.length > 0) {
        utterance.voice = maleVoices[0];
    } else {
        // Fallback to first available matching language
        const fallback = voices.find(v => v.lang.startsWith(lang.split('-')[0]));
        if (fallback) utterance.voice = fallback;
    }

    window.speechSynthesis.speak(utterance);
};

export const getViralScript = (eventType, data = {}) => {
    const scripts = {
        'start': [
            "Est-ce que LE BRISEUR peut détruire ce chiffre ?",
            "Nouveau défi : 60 d'entraînement intense.",
            "Préparez-vous à voir la puissance des mathématiques."
        ],
        'hit': [
            "Quel coup critique !",
            "Ça descend !",
            "Regardez-moi ça !"
        ],
        'won': [
            "Mission accomplie ! Le chiffre est brisé.",
            "C'est terminé ! Victoire totale.",
            "La simulation est finie. Incroyable."
        ]
    };

    const options = scripts[eventType] || ["Incroyable."];
    return options[Math.floor(Math.random() * options.length)];
};

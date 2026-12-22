/**
 * Voice Input (Speech-to-Text) & Text-to-Speech Hook for Bintang AI.
 * Supports Web Speech API for real-time voice dictation (Bahasa Indonesia & English)
 * and dual TTS engine: instant Browser SpeechSynthesis or Gemini 3.8 Neural TTS (`/api/tts`).
 */

import { useState, useRef, useEffect, useCallback } from "../lib/react-htm.js";
import { fetchNeuralTtsAudio } from "../services/api.js";
import { stripMarkdownForSpeech } from "../utils/markdown.js";

export function useVoice({ speechLang = "id-ID", ttsEngine = "browser", speechRate = 1.0, onTranscript, onNotify }) {
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState(null);
  const recognitionRef = useRef(null);
  const audioRef = useRef(null);

  const stopSpeaking = useCallback(() => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    async (messageId, rawMarkdown) => {
      if (speakingMessageId === messageId) {
        stopSpeaking();
        return;
      }
      stopSpeaking();

      const cleanText = stripMarkdownForSpeech(rawMarkdown);
      if (!cleanText) return;

      if (ttsEngine === "gemini") {
        try {
          setSpeakingMessageId(messageId);
          const wavBlob = await fetchNeuralTtsAudio(cleanText, "Kore");
          const audioUrl = URL.createObjectURL(wavBlob);
          const audio = new Audio(audioUrl);
          audio.playbackRate = speechRate;
          audioRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(audioUrl);
            setSpeakingMessageId(null);
          };
          audio.onerror = () => {
            URL.revokeObjectURL(audioUrl);
            setSpeakingMessageId(null);
          };
          await audio.play();
          return;
        } catch (err) {
          if (onNotify) {
            onNotify("Gemini TTS gagal, beralih otomatis ke suara browser.");
          }
          // Fall through seamlessly to browser speechSynthesis
        }
      }

      if (!("speechSynthesis" in window)) {
        if (onNotify) onNotify("Browser Anda tidak mendukung fitur Text-to-Speech.");
        setSpeakingMessageId(null);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = speechLang;
      utterance.rate = speechRate;

      const voices = window.speechSynthesis.getVoices();
      const preferredVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(speechLang.slice(0, 2).toLowerCase())) ||
        voices[0];
      if (preferredVoice) utterance.voice = preferredVoice;

      utterance.onstart = () => setSpeakingMessageId(messageId);
      utterance.onend = () => setSpeakingMessageId(null);
      utterance.onerror = () => setSpeakingMessageId(null);

      setSpeakingMessageId(messageId);
      window.speechSynthesis.speak(utterance);
    },
    [speakingMessageId, stopSpeaking, ttsEngine, speechLang, speechRate, onNotify]
  );

  const toggleListening = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (onNotify) {
        onNotify("Browser ini belum mendukung Voice Input. Gunakan Google Chrome atau Microsoft Edge.");
      }
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = speechLang;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += res[0].transcript;
        } else {
          interimChunk += res[0].transcript;
        }
      }
      if (onTranscript) {
        onTranscript({ finalChunk, interimChunk });
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === "not-allowed") {
        if (onNotify) onNotify("Izin mikrofon ditolak. Aktifkan akses mikrofon pada browser Anda.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        if (onNotify) onNotify(`Kendala input suara: ${event.error}`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }, [isListening, speechLang, onTranscript, onNotify]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (_) {}
      }
    };
  }, [stopSpeaking]);

  return {
    isListening,
    speakingMessageId,
    toggleListening,
    speakText,
    stopSpeaking,
  };
}

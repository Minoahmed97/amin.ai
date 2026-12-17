"use client";

import type { MouseEvent } from "react";
import { useEffect, useRef, useState } from "react";

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechResultEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechRecognitionError = { error: string };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionError) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechConstructor = new () => SpeechRecognitionLike;

type Props = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  required?: boolean;
  maxLength?: number;
};

export default function VoiceTextarea({
  id, label, value, onChange, placeholder, rows = 7, required, maxLength = 60000,
}: Props) {
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const latestValueRef = useRef(value);
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState("");

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
  }, []);

  async function toggleVoice(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const browserWindow = window as unknown as {
      SpeechRecognition?: SpeechConstructor;
      webkitSpeechRecognition?: SpeechConstructor;
    };
    const Recognition = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus("الإملاء الصوتي غير مدعوم في هذا المتصفح. استخدم متصفحاً يدعم Speech Recognition.");
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceStatus("المتصفح لا يتيح طلب إذن الميكروفون لهذا الموقع.");
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());

      const recognition = new Recognition();
      recognition.lang = "ar-EG";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onresult = (resultEvent) => {
        let transcript = "";
        for (let index = resultEvent.resultIndex; index < resultEvent.results.length; index += 1) {
          const result = resultEvent.results[index];
          if (result.isFinal) transcript += result[0].transcript;
        }
        if (transcript.trim()) {
          const separator = value.trim() ? "\n" : "";
          onChange((value + separator + transcript.trim()).slice(0, maxLength));
        }
      };
      recognition.onerror = (recognitionError) => {
        setVoiceStatus(recognitionError.error === "not-allowed"
          ? "لم يمنح المتصفح إذن استخدام الميكروفون."
          : "تعذر التقاط الصوت. تحقق من الميكروفون وصلاحيات المتصفح.");
        setListening(false);
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      setVoiceStatus("تحدث الآن بالعربية؛ سيضيف المتصفح النص إلى المربع.");
      setListening(true);
      recognition.start();
    } catch (error) {
      setListening(false);
      const name = error instanceof Error ? error.name : "";
      setVoiceStatus(name === "NotAllowedError" || name === "PermissionDeniedError"
        ? "لم تمنح إذن استخدام الميكروفون."
        : "تعذر بدء الإملاء الصوتي. تحقق من صلاحيات الميكروفون.");
    }
  }

  return (
    <div className="voice-field">
      <div className="voice-field-heading">
        <label htmlFor={id}>{label}</label>
        <button className={listening ? "mic-button is-listening" : "mic-button"}
          type="button" onClick={toggleVoice} aria-pressed={listening}>
          {listening ? "إيقاف الميكروفون" : "إملاء صوتي"}
        </button>
      </div>
      <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder} rows={rows} maxLength={maxLength} required={required} />
      <div className="voice-help" aria-live="polite">
        {voiceStatus || "عند أول استخدام للإملاء قد يطلب المتصفح إذن الميكروفون."}
      </div>
    </div>
  );
}

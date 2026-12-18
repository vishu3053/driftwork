// Mic button for the Copilot.
// - Browsers: the browser's own speech recognition (free, nothing is sent to our server).
// - Phones: records a short clip and the server transcribes it with Gemini (needs AI on).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import { ai } from '../api/client';
import { haptic, toast } from './motion';
import { useTheme } from '../theme';

const MAX_SECONDS = 45;
const WebSpeech = Platform.OS === 'web' && typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export default function VoiceButton(props) {
  if (Platform.OS === 'web') return WebSpeech ? <WebVoice {...props} /> : null;
  return <NativeVoice {...props} />;
}

function MicView({ state, onPress, label }) {
  const t = useTheme();
  const recording = state === 'recording';
  return (
    <Pressable
      onPress={onPress}
      disabled={state === 'busy'}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.btn, { backgroundColor: recording ? t.danger : t.surfaceAlt }]}
    >
      {state === 'busy' ? <ActivityIndicator size="small" color={t.text} /> : <Ionicons name={recording ? 'stop' : 'mic'} size={20} color={recording ? '#fff' : t.text} />}
      {recording && <View style={[styles.pulse, { borderColor: t.danger }]} />}
    </Pressable>
  );
}

function WebVoice({ onText, disabled }) {
  const [state, setState] = useState('idle');
  const rec = useRef(null);
  const toggle = () => {
    if (disabled) return;
    if (state === 'recording') return rec.current?.stop();
    const r = new WebSpeech();
    r.lang = navigator.language || 'en-US';
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => onText(Array.from(e.results).map((x) => x[0].transcript).join(' '));
    r.onerror = (e) => e.error !== 'aborted' && toast.error('Voice input failed', { description: e.error === 'not-allowed' ? 'Allow microphone access for this site.' : 'Please try again.' });
    r.onend = () => setState('idle');
    rec.current = r;
    r.start();
    setState('recording');
  };
  return <MicView state={state} onPress={toggle} label={state === 'recording' ? 'Stop voice input' : 'Ask by voice'} />;
}

function NativeVoice({ onText, disabled, beforeStart }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState('idle');
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const stop = async () => {
    clearTimeout(timer.current);
    setState('busy');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      if (!recorder.uri) throw new Error('No recording was made.');
      const base64 = await new File(recorder.uri).base64();
      const ext = recorder.uri.split('.').pop()?.toLowerCase();
      const mimeType = ext === 'wav' ? 'audio/wav' : ext === 'mp3' ? 'audio/mp3' : ext === 'ogg' ? 'audio/ogg' : 'audio/aac';
      const text = await ai.transcribe(base64, mimeType);
      if (text) onText(text);
      else toast("Didn't catch that", { description: 'Try again a little closer to the mic.' });
    } catch (err) {
      toast.error('Voice input failed', { description: err.message });
    } finally {
      setState('idle');
    }
  };

  const start = async () => {
    if (disabled || (beforeStart && !beforeStart())) return;
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) return toast.error('Microphone access is off', { description: 'Turn it on in Settings to ask by voice.' });
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    haptic.light();
    setState('recording');
    timer.current = setTimeout(stop, MAX_SECONDS * 1000);
  };

  return <MicView state={state} onPress={state === 'recording' ? stop : start} label={state === 'recording' ? 'Stop recording' : 'Ask by voice'} />;
}

const styles = StyleSheet.create({
  btn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: 54, height: 54, borderRadius: 27, borderWidth: 2, opacity: 0.5 },
});

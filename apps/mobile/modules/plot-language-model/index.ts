/**
 * The language model that ships on the phone (Apple Intelligence), asked to
 * fill in a fixed form from one sentence. It runs on the device: nothing is
 * sent anywhere and there is no cost per request.
 *
 * Missing on any platform but iOS, on iOS before 26, on phones that cannot run
 * Apple Intelligence, and in a build made before this module was added. Every
 * one of those reads as 'unsupported', and callers hide the feature.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type LanguageModelStatus = 'available' | 'notEligible' | 'notEnabled' | 'notReady' | 'unsupported';

export type FormField = {
  name: string;
  description: string;
  kind: 'choice' | 'choices' | 'int' | 'bool';
  choices?: string[];
  min?: number;
  max?: number;
};

type PlotLanguageModelNative = {
  getStatus(): Promise<string>;
  fillForm(instructions: string, prompt: string, fields: FormField[]): Promise<string>;
};

const native = requireOptionalNativeModule<PlotLanguageModelNative>('PlotLanguageModel');

const STATUSES: LanguageModelStatus[] = ['available', 'notEligible', 'notEnabled', 'notReady', 'unsupported'];

export async function getLanguageModelStatus(): Promise<LanguageModelStatus> {
  if (Platform.OS !== 'ios' || !native) return 'unsupported';
  try {
    const status = await native.getStatus();
    return STATUSES.includes(status as LanguageModelStatus) ? (status as LanguageModelStatus) : 'unsupported';
  } catch {
    return 'unsupported';
  }
}

/** The model's answer as a JSON string. Rejects when the model is unavailable or fails. */
export async function fillForm(instructions: string, prompt: string, fields: FormField[]): Promise<string> {
  if (Platform.OS !== 'ios' || !native) throw new Error('ERR_MODEL_UNAVAILABLE');
  return native.fillForm(instructions, prompt, fields);
}

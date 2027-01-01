import { asset } from './lib.js';

export const EMOJI = [
  '😀', '😃', '😄', '😁', '😆', '😅',
  '😂', '😊', '😍', '🥰', '😘', '😋',
  '😜', '🤗', '🤔', '🙂', '😉', '😌',
  '😎', '🥳', '😢', '😭', '😤', '😴',
  '👍', '👎', '👌', '👏', '🙌', '🙏',
  '💪', '👋', '❤️', '🧡', '💛', '💚',
  '💙', '💜', '✨', '🔥', '🎉', '🌲',
  '🌊', '☕', '🍕', '🥂', '☀️', '🌈',
];

export const LOCATIONS = [
  {
    id: 'boathouse',
    name: 'Lake Savern Boathouse',
    address: 'North Shore Road · 1.2 mi away',
    lat: 46.0153,
    lon: -114.1232,
  },
  {
    id: 'copper-cup',
    name: 'The Copper Cup',
    address: '8 Station Street · 0.8 mi away',
    lat: 46.0212,
    lon: -114.1188,
  },
  {
    id: 'provisions',
    name: 'Pines & Provisions',
    address: '14 Market Lane · 0.4 mi away',
    lat: 46.0194,
    lon: -114.1271,
  },
];

// 32-bar waveforms measured from the bundled WAV files. Recording waveforms are
// built the same way from live microphone levels in src/main.js.
export const VOICE_WAVEFORMS = {
  weekend: [
    0.84, 0.75, 0.51, 0.88, 0.66, 0.74, 1, 0.77,
    0.77, 0.44, 0.45, 0.67, 0.86, 0.78, 0.56, 0.8,
    0.68, 0.81, 0.85, 0.93, 0.84, 0.66, 0.12, 0.47,
    0.93, 0.65, 0.79, 0.91, 0.76, 0.76, 0.47, 0.12,
  ],
  reply: [
    0.49, 0.82, 0.52, 0.53, 0.41, 0.12, 0.12, 0.12,
    0.71, 0.4, 0.52, 0.6, 1, 0.53, 0.12, 0.12,
    0.34, 0.67, 0.7, 0.6, 0.88, 0.6, 0.35, 0.66,
    0.64, 0.47, 0.57, 0.9, 0.38, 0.12, 0.12, 0.12,
  ],
};

// Reference waveforms measured from the supplied iMessage crops. `preview`
// keeps 38 source samples for the scrub view; the player thins its resting
// view to the 21 evenly spaced samples that are visible in the compact crop.
// `sent` is the 39-bar waveform of the green sent voice bubble.
export const REFERENCE_WAVEFORMS = {
  preview: [
    0.3529, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529,
    0.3529, 0.3529, 0.4412, 0.5294, 0.6471, 0.7647, 0.7941, 0.8235,
    0.8235, 0.8235, 1, 0.9412, 0.8824, 0.8529, 0.8235, 0.8235,
    0.8235, 0.5882, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529,
    0.3529, 0.3529, 0.3529, 0.3529, 0.3529, 0.3529,
  ],
  sent: [
    0.4476, 0.3333, 0.3143, 0.2952, 0.3143, 0.3048, 0.2952, 0.2762,
    0.2952, 0.3333, 0.2571, 0.2762, 0.2762, 0.3143, 0.3333, 0.3905,
    0.3524, 0.3143, 0.5048, 0.4667, 0.4286, 0.5238, 0.5048, 0.4857,
    0.4476, 0.5238, 0.6, 0.5048, 0.4095, 0.4476, 0.7143, 1,
    0.8667, 0.8095, 0.7524, 0.7714, 0.6952, 0.6, 0.1048,
  ],
  // Levels are pre-shaped for the live meter's peak + 0.62 power curve so
  // the 53 visible bars land on the heights measured from the recording crop.
  recording: [
    0.12925, 0.20557, 0.12925, 0.20557, 0.2339, 0.39534, 0.43136, 0.17865,
    0.15319, 0.15319, 0.12925, 0.10689, 0.09632, 0.05009, 0.05841, 0.08618,
    0.06721, 0.10689, 0.06721, 0.06721, 0.10689, 0.08618, 0.06721, 0.10689,
    0.06721, 0.12925, 0.08618, 0.06721, 0.4132, 0.50693, 0.44982, 0.43136,
    0.58705, 0.29462, 0.62876, 0.54643, 0.71541, 0.58705, 0.62876, 0.95008,
    0.62876, 0.71541, 0.71541, 1, 0.62876, 0.26359, 0.2339, 0.15319, 0.10689,
    0.10689, 0.10689, 0.05841, 0.05841,
  ],
};

export function createReferenceSentMessages() {
  return [
    {
      id: 'reference-sent-title',
      isTitle: true,
      text: '前天 00:32',
    },
    {
      id: 'reference-sent-voice',
      type: 'sent',
      kind: 'voice',
      audioUrl: asset('media/voice-reference-sent.wav'),
      duration: 0.4,
      waveform: REFERENCE_WAVEFORMS.sent,
      bars: 39,
      // The reference crop shows the first six of the 39 bars played while
      // the floored clock still reads 00:00. Start the short mock clip there.
      initialSeek: 0.0615,
      speed: 1,
    },
  ];
}

export const REPLY_POOLS = {
  maya: [
    'That works for me. Want me to send the directions?',
    "Love it. I'll add it to our plans ✅",
    'Perfect — see you Friday! 🌲',
  ],
  default: [
    'Sounds good to me! 👍',
    "Love that — let's do it.",
    'Perfect, thanks for letting me know!',
    'Noted! I’ll get back to you in a bit.',
  ],
};

export function createInitialMessages() {
  return [
    { id: 'maya-title', isTitle: true, text: 'Today · 10:42 AM' },
    {
      id: 'maya-1',
      type: 'received',
      kind: 'text',
      text: 'Morning! I found a cabin by the lake for Friday. Fireplace, a little dock, and room for all four of us.',
    },
    {
      id: 'maya-2',
      type: 'sent',
      kind: 'text',
      text: 'Oh wow. That reflection 😍 Is the dock private?',
    },
    {
      id: 'maya-3',
      type: 'received',
      kind: 'voice',
      audioUrl: asset('media/voice-weekend.wav'),
      duration: 14.67,
      waveform: VOICE_WAVEFORMS.weekend,
      transcript:
        'Hey Alex, I found a cabin by the lake for Friday. It has a fireplace, a little dock, and room for all four of us. Have a listen and tell me what you think.',
      transcribed: false,
      transcriptOpen: false,
      speed: 1,
    },
    {
      id: 'maya-4',
      type: 'received',
      kind: 'text',
      text: "It's all ours until Sunday. Breakfast is included, too.",
    },
  ];
}

import { appConfig } from '../../config/env.js';

export const buildTwimlGreeting = (prompt: string, actionUrl: string): string => {
  const voice = appConfig.VOICE_VOICE_STYLE;
  const timeout = appConfig.VOICE_GATHER_TIMEOUT;

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Gather input="speech" action="${actionUrl}/voice/turn" method="POST" timeout="${timeout}" language="${appConfig.VOICE_LOCALE}">`,
    `    <Say voice="${voice}">${prompt}</Say>`,
    '  </Gather>',
    `  <Say voice="${voice}">No input received. Goodbye.</Say>`,
    '  <Hangup/>',
    '</Response>',
  ].join('\n');
};

export const buildTwiml = (
  replyText: string,
  nextActionUrl: string,
  shouldContinue: boolean,
): string => {
  const voice = appConfig.VOICE_VOICE_STYLE;

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Say voice="${voice}">${replyText}</Say>`,
  ];

  if (shouldContinue) {
    body.push(`  <Redirect method="POST">${nextActionUrl}</Redirect>`);
  } else {
    body.push('  <Hangup/>');
  }

  body.push('</Response>');
  return body.join('\n');
};

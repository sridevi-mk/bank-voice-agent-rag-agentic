export type RagDoc = {
  id: string;
  title: string;
  section: 'faq' | 'policy' | 'troubleshooting';
  content: string;
  tags: string[];
};

export const faqDocs: RagDoc[] = [
  {
    id: 'faq-balance-lookup',
    section: 'faq',
    title: 'Checking account balance',
    tags: ['balance', 'account', 'check', 'available', 'amount'],
    content:
      'To check balance, say or type "check balance for account <account_id>". The account can be spoken as a number like "001", and the system will match it to the configured account format.',
  },
  {
    id: 'faq-transactions',
    section: 'faq',
    title: 'Viewing transactions',
    tags: ['transactions', 'statement', 'history', 'recent'],
    content:
      'To view transactions, ask for "show transactions for account <account_id>" and optionally provide count or range preferences like last 5 or for last 7 days.',
  },
  {
    id: 'faq-transfers',
    section: 'faq',
    title: 'Initiating a transfer',
    tags: ['transfer', 'send', 'beneficiary', 'confirmation', 'challenge'],
    content:
      'Transfers are supported for authenticated test accounts only and require account, beneficiary, and amount. After submission, confirm before execution.',
  },
  {
    id: 'policy-explain-balances',
    section: 'policy',
    title: 'What can the agent explain',
    tags: ['explain', 'help', 'account', 'card', 'limits'],
    content:
      'This agent can explain account summaries, transaction behavior, and card status in plain language. It cannot perform financial advice or investment advice.',
  },
  {
    id: 'faq-block-card',
    section: 'faq',
    title: 'Blocking a card',
    tags: ['block', 'card', 'active', 'inactive', 'status'],
    content:
      'To block a card, say "block card <card-id>". The system will confirm and run a verification challenge for high risk actions.',
  },
  {
    id: 'faq-mic-voice',
    section: 'troubleshooting',
    title: 'Voice input tips',
    tags: ['voice', 'microphone', 'recognition', 'speech', 'stt'],
    content:
      'Use a quiet environment, allow microphone access, and speak one request at a time. You can also type the same command in Text Agent mode for reliable input.',
  },
  {
    id: 'rag-onboarding-kyc',
    section: 'policy',
    title: 'Onboarding KYC requirements',
    tags: ['kyc', 'documents', 'onboarding', 'account setup', 'pdf', 'unstructured', 'account setup pdf'],
    content:
      'From the unstructured onboarding notes and account setup PDF: required KYC documents are a government-issued photo ID, a recent utility bill or bank statement for address proof, and a signed customer declaration. For non-resident applicants, a tax ID letter is required.',
  },
  {
    id: 'rag-overdraft-fee-policy',
    section: 'policy',
    title: 'Overdraft fee policy',
    tags: ['overdraft', 'fee', 'policy', 'support handbook', 'late', 'pdf', 'account setup pdf', 'overdraft policy'],
    content:
      'From the support handbook PDF: overdraft is allowed up to $50 for eligible accounts. Standard fee is $34 per incident, capped at 2 overdrafts per billing cycle unless pre-authorized protection is enabled. Repeat overdrafts may trigger a temporary spend restriction and fraud risk review before further approvals.',
  },
];

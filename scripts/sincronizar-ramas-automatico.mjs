#!/usr/bin/env node
import { sincronizar } from './sincronizar-ramas.mjs';

process.env.GIT_TERMINAL_PROMPT = '0';
process.env.GIT_ASKPASS = '/bin/false';
process.env.GCM_INTERACTIVE = 'Never';

sincronizar({ automatico: true });

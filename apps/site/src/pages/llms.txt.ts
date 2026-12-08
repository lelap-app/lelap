// `llms.txt`: an index of the docs for language models.
import type { APIRoute } from 'astro';

import { llmsIndex, renderDocs, textResponse } from '../lib/llms';

export const GET: APIRoute = async () => textResponse(llmsIndex(await renderDocs()));

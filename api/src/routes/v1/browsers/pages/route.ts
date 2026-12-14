import type { FastifyInstance } from 'fastify'
import type { BrowserManager } from '../../../../browser/manager.ts'
import { GetListOfPages } from './get.ts'
import { CreatePage } from './post.ts'
import { GetPage } from './id/get.ts'
import { UpdatePage } from './id/patch.ts'
import { DeletePage } from './id/delete.ts'
import { GetPageSnapshot } from './id/snapshot/get.ts'
import { ClickPage } from './id/click/post.ts'
import { FillPage } from './id/fill/post.ts'
import { GetPageScroll } from './id/scroll/get.ts'
import { ScrollPage } from './id/scroll/post.ts'
import { ReloadPage } from './id/reload/post.ts'
import { ScreenshotPage } from './id/screenshot/post.ts'
import { CaptchaPage } from './id/captcha/post.ts'
import { GetPageHandoff } from './id/handoff/get.ts'
import { RequestPageHandoff } from './id/handoff/post.ts'
import { ResolvePageHandoff } from './id/handoff/resolve/post.ts'
import { WaitPage } from './id/wait/post.ts'
import { PressPage } from './id/press/post.ts'
import { SelectPage } from './id/select/post.ts'
import { UploadPage } from './id/upload/post.ts'
import { HoverPage } from './id/hover/post.ts'
import { BackPage } from './id/back/post.ts'
import { ForwardPage } from './id/forward/post.ts'
import { EvalPage } from './id/eval/post.ts'
import { DialogPage } from './id/dialog/post.ts'

export async function PagesRoutesV1(fastify: FastifyInstance, { browserManager }: { browserManager: BrowserManager }) {
    GetListOfPages('/', fastify, { browserManager })
    CreatePage('/', fastify, { browserManager })
    GetPage('/:id', fastify, { browserManager })
    UpdatePage('/:id', fastify, { browserManager })
    GetPageSnapshot('/:id/snapshot', fastify, { browserManager })
    ScreenshotPage('/:id/screenshot', fastify, { browserManager })
    CaptchaPage('/:id/captcha', fastify, { browserManager })
    GetPageHandoff('/:id/handoff', fastify, { browserManager })
    RequestPageHandoff('/:id/handoff', fastify, { browserManager })
    ResolvePageHandoff('/:id/handoff/resolve', fastify, { browserManager })
    ClickPage('/:id/click', fastify, { browserManager })
    FillPage('/:id/fill', fastify, { browserManager })
    PressPage('/:id/press', fastify, { browserManager })
    SelectPage('/:id/select', fastify, { browserManager })
    UploadPage('/:id/upload', fastify, { browserManager })
    HoverPage('/:id/hover', fastify, { browserManager })
    BackPage('/:id/back', fastify, { browserManager })
    ForwardPage('/:id/forward', fastify, { browserManager })
    EvalPage('/:id/eval', fastify, { browserManager })
    DialogPage('/:id/dialog', fastify, { browserManager })
    WaitPage('/:id/wait', fastify, { browserManager })
    GetPageScroll('/:id/scroll', fastify, { browserManager })
    ScrollPage('/:id/scroll', fastify, { browserManager })
    ReloadPage('/:id/reload', fastify, { browserManager })
    DeletePage('/:id', fastify, { browserManager })
}

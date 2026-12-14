import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, join } from 'node:path';

export interface ChromeProfile {
    executablePath: string;
    userDataDir: string;
}

export async function loadChromeProfile(): Promise<ChromeProfile> {
    const localAppData = process.env.LOCALAPPDATA;
    if (process.platform !== 'win32' || !localAppData || !isAbsolute(localAppData)) {
        throw new Error('The dedicated Google Chrome profile requires Windows and an absolute LOCALAPPDATA path.');
    }

    try {
        const root = join(await realpath(localAppData), 'AgenticBrowser', 'Chrome');
        const userDataDir = join(root, 'agent');
        if ((await realpath(userDataDir)).toLowerCase() !== userDataDir.toLowerCase() || !(await stat(userDataDir)).isDirectory()) {
            throw new Error('The Agentic Browser profile must be a directory at its configured location.');
        }

        const { executablePath } = JSON.parse(await readFile(join(root, 'profile.json'), 'utf8'));
        if (typeof executablePath !== 'string' || !isAbsolute(executablePath) ||
            basename(executablePath).toLowerCase() !== 'chrome.exe' || !(await stat(executablePath)).isFile()) {
            throw new Error('profile.json must point to an installed chrome.exe.');
        }
        return { executablePath, userDataDir };
    } catch (error) {
        throw new Error('Could not load the dedicated Chrome profile. Run scripts/New-AgentChromeProfile.ps1 first.', { cause: error });
    }
}

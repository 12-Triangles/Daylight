import { randomInt, randomBytes, scryptSync } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

const prompt = createInterface({ input: stdin, output: stdout });
const ask = async (label) => (await prompt.question(label)).trim();
const yes = async (label) => /^y(es)?$/i.test(await ask(label + ' [y/N] '));
const firebase = ['exec', '--', 'firebase'];
function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(`${bin} ${args[0]} stopped (${result.signal ?? result.status}).`);
  return result.stdout;
}
function capture(bin, args) {
  return run(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}
function available(bin, args) {
  return spawnSync(bin, args, { stdio: 'ignore' }).status === 0;
}

async function demo() {
  const java = spawnSync(
    process.env['JAVA_HOME'] ? `${process.env['JAVA_HOME']}/bin/java` : 'java',
    ['-version'],
    { encoding: 'utf8' },
  );
  if (Number(/version "(\d+)/.exec(java.stderr ?? '')?.[1] ?? 0) < 21 || java.status !== 0)
    throw new Error('Install Java 21+ or set JAVA_HOME to its location.');
  const localSecrets = 'functions/.secret.local';
  if (!existsSync(localSecrets)) copyFileSync('functions/.secret.local.example', localSecrets);
  else if (!/^TINYPNG_API_KEY[ \t]*=/m.test(readFileSync(localSecrets, 'utf8')))
    appendFileSync(localSecrets, '\nTINYPNG_API_KEY=\n');
  const env = { ...process.env, VITE_DAYLIGHT_USE_EMULATORS: 'true' };
  run('npm', ['run', 'build'], { env });
  console.log(
    '\nOpen http://127.0.0.1:5173 when Vite is ready. Pair the wall view with npm run pair -- YOUR_CODE in another terminal. Demo PIN: 2468. Press Ctrl+C here to stop.',
  );
  run(
    'npm',
    [
      ...firebase,
      'emulators:exec',
      '--only',
      'auth,firestore,functions,storage',
      '--project',
      'demo-daylight',
      'npm run seed && npm start -w @daylight/board -- --host 127.0.0.1 --strictPort',
    ],
    { env },
  );
}

async function household() {
  if (!available('gcloud', ['--version']))
    throw new Error('Install the Google Cloud CLI before setting up a household.');
  const projectMode = await ask('Project: 1) Create a new project  2) Use an existing project: ');
  if (projectMode !== '1' && projectMode !== '2')
    throw new Error('Choose 1 (create) or 2 (existing).');
  const project = await ask('Firebase project ID: ');
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || project.startsWith('demo-'))
    throw new Error('Enter a valid production Firebase project ID.');
  const email = (await ask('Google email for the first adult: ')).toLowerCase();
  if (!/^[^\s,@/]+@[^\s,@/]+\.[^\s,@/]+$/.test(email))
    throw new Error('Enter one valid Google email.');
  const billing = await ask('Cloud billing account ID (XXXXXX-XXXXXX-XXXXXX): ');
  if (!/^[A-Z0-9]{6}(?:-[A-Z0-9]{6}){2}$/i.test(billing))
    throw new Error('Enter a billing account ID.');
  console.log(
    `\nProject: ${project}. Daylight will provision missing Firebase resources, use the selected billing account when billing is disabled, configure Google access, and prepare a deployment.`,
  );
  if (!(await yes('Continue with this project?'))) return;
  if (!available('gcloud', ['auth', 'print-access-token'])) run('gcloud', ['auth', 'login']);
  if (!available('npm', [...firebase, 'projects:list', '--json']))
    run('npm', [...firebase, 'login']);
  const projectExists = available('gcloud', ['projects', 'describe', project]);
  if (projectMode === '2' && !projectExists)
    throw new Error('The signed-in Google Cloud account cannot access this project.');
  if (projectMode === '1' && projectExists)
    throw new Error(
      'This project already exists. Rerun setup and choose the existing project option.',
    );
  run('bash', ['scripts/bootstrap-gcp.sh', '--project', project, '--billing-account', billing]);

  console.log(
    'In Firebase Authentication, enable Anonymous and Google sign-in. Follow the printed Google OAuth consent instructions. Use a dedicated household Google account for the integration.',
  );
  console.log(
    `In https://console.firebase.google.com/project/${project}/storage, create the default Storage bucket if it does not exist. Use production mode. Daylight will deploy its own rules.`,
  );
  await ask('Press Enter after Auth, Storage, and OAuth are ready. ');
  const projectNumber = capture('gcloud', [
    'projects',
    'describe',
    project,
    '--format=value(projectNumber)',
  ]).trim();
  if (!/^\d+$/.test(projectNumber))
    throw new Error('Cannot identify the Firebase Storage service agent.');
  run('gcloud', [
    'projects',
    'add-iam-policy-binding',
    project,
    `--member=serviceAccount:service-${projectNumber}@gcp-sa-firebasestorage.iam.gserviceaccount.com`,
    '--role=roles/firebaserules.firestoreServiceAgent',
    '--condition=None',
  ]);
  const secrets = ['GOOGLE_OAUTH_CLIENT', 'GOOGLE_REFRESH_TOKEN'];
  const hasSecret = (secret) =>
    available('gcloud', [
      'secrets',
      'versions',
      'describe',
      'latest',
      '--secret',
      secret,
      '--project',
      project,
    ]);
  if (
    !secrets.every(hasSecret) ||
    (await yes('Replace existing Google integration credentials?'))
  ) {
    const client = await ask('Absolute path to the downloaded OAuth web-client JSON: ');
    if (!existsSync(client)) throw new Error('The OAuth client file was not found.');
    const account = await ask('Google email of the integration account: ');
    if (!account) throw new Error('Enter the household integration account email.');
    run(process.execPath, [
      'scripts/mint-token.ts',
      '--client',
      client,
      '--project',
      project,
      '--account',
      account,
    ]);
  }
  if (!hasSecret('BOARD_PIN_HASH') || (await yes('Replace the current board PIN?'))) {
    const pin = String(randomInt(100000, 1000000));
    const salt = randomBytes(16);
    const hash = ['scrypt', salt.toString('hex'), scryptSync(pin, salt, 32).toString('hex')].join(
      '$',
    );
    run(
      'npm',
      [
        ...firebase,
        'functions:secrets:set',
        'BOARD_PIN_HASH',
        '--project',
        project,
        '--data-file',
        '-',
      ],
      { input: hash, stdio: ['pipe', 'inherit', 'inherit'] },
    );
    console.log(`Board PIN: ${pin}. Save it somewhere private.`);
  }

  if (!hasSecret('TINYPNG_API_KEY') || (await yes('Replace the current TinyPNG API key?'))) {
    console.log(
      'Create a TinyPNG API key at https://tinypng.com/developers and paste it into the Firebase prompt.',
    );
    run('npm', [...firebase, 'functions:secrets:set', 'TINYPNG_API_KEY', '--project', project]);
  }

  run('npm', ['run', 'build', '-w', '@daylight/shared']);
  run(process.execPath, ['scripts/bootstrap-sheet.ts', '--project', project]);
  run(process.execPath, ['scripts/setup-household.ts', '--project', project, '--adult', email]);

  const list = JSON.parse(
    capture('npm', [...firebase, 'apps:list', 'WEB', '--project', project, '--json']),
  ).result;
  const found = list.find((app) => app.displayName === 'Daylight');
  const appId =
    found?.appId ??
    JSON.parse(
      capture('npm', [
        ...firebase,
        'apps:create',
        'WEB',
        'Daylight',
        '--project',
        project,
        '--json',
      ]),
    ).result.appId;
  const result = JSON.parse(
    capture('npm', [...firebase, 'apps:sdkconfig', 'WEB', appId, '--project', project, '--json']),
  ).result;
  const config = result.sdkConfig ?? result;
  const names = {
    projectId: 'PROJECT_ID',
    appId: 'APP_ID',
    apiKey: 'API_KEY',
    authDomain: 'AUTH_DOMAIN',
    messagingSenderId: 'MESSAGING_SENDER_ID',
    storageBucket: 'STORAGE_BUCKET',
  };
  if (config.projectId !== project)
    throw new Error('Firebase SDK config belongs to another project.');
  const contents =
    'VITE_DAYLIGHT_USE_EMULATORS=false\n' +
    Object.entries(names)
      .map(([key, name]) => {
        const value = config[key];
        if (typeof value !== 'string' || !/^[a-z0-9_:.-]+$/i.test(value))
          throw new Error(`Invalid Firebase config: ${key}`);
        return `VITE_FIREBASE_${name}=${value}`;
      })
      .join('\n') +
    '\n';
  const file = 'apps/board/.env.production.local';
  if (
    existsSync(file) &&
    readFileSync(file, 'utf8') !== contents &&
    !(await yes('Replace the existing local production web config?'))
  )
    return;
  writeFileSync(file, contents, { mode: 0o600 });
  if (
    !(await yes(`Deploy Hosting, Functions, Firestore rules, and Storage rules to ${project} now?`))
  )
    return;
  run('npm', [
    ...firebase,
    'deploy',
    '--only',
    'hosting,functions,firestore:rules,storage',
    '--project',
    project,
  ]);
  console.log(
    `\nOpen https://${project}.web.app on your phone and sign in as ${email}. It can take a few minutes for household data to finish its first scheduled sync. Open the board on your wall device and enter its pairing code in phone Settings. Follow Set up your household to add people and connect calendars.`,
  );
}

try {
  if (!existsSync('node_modules/.bin/firebase'))
    throw new Error('Run npm ci from the Daylight directory first.');
  const selected =
    process.argv[2] ?? (await ask('Choose setup: 1) Local demo  2) Household Firebase project: '));
  if (selected === '1' || selected === '--demo') {
    prompt.close();
    await demo();
  } else if (selected === '2' || selected === '--household') await household();
  else throw new Error('Choose 1 (demo) or 2 (household).');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  prompt.close();
}

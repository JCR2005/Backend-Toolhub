const path = require('path');
const fs = require('fs/promises');
const { exec } = require('child_process');
const { promisify } = require('util');
const execP = promisify(exec);
const { v4: uuidv4 } = require('uuid');

const base = __dirname;
const jobsBase = path.join(base, 'jobs');
const jobsPending = path.join(jobsBase, 'pending');
const jobsProcessing = path.join(jobsBase, 'processing');
const jobsDone = path.join(jobsBase, 'done');
const jobsError = path.join(jobsBase, 'error');
const outputsDir = path.join(base, 'outputs');

async function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

async function ensureDirs(){
  await fs.mkdir(jobsPending, { recursive: true });
  await fs.mkdir(jobsProcessing, { recursive: true });
  await fs.mkdir(jobsDone, { recursive: true });
  await fs.mkdir(jobsError, { recursive: true });
  await fs.mkdir(outputsDir, { recursive: true });
}

async function pickJob(){
  const files = await fs.readdir(jobsPending).catch(()=>[]);
  for(const f of files){
    if(!f.endsWith('.json')) continue;
    const src = path.join(jobsPending, f);
    const dest = path.join(jobsProcessing, f);
    try{
      await fs.rename(src, dest); // atomic move -> locks it for processing
      return dest;
    }catch(e){
      // couldn't move, maybe another worker took it; continue
    }
  }
  return null;
}

async function processJob(jobFile){
  try{
    const raw = await fs.readFile(jobFile, 'utf8');
    const job = JSON.parse(raw);
    console.log('Processing job', job.id);

    // run conversion using soffice/libreoffice
    const convertCmd1 = `soffice --headless --convert-to docx --outdir ${path.dirname(job.outputPath)} ${job.inputPath}`;
    const convertCmd2 = `libreoffice --headless --convert-to docx --outdir ${path.dirname(job.outputPath)} ${job.inputPath}`;
    try{
      await execP(convertCmd1, { timeout: 120000 });
    }catch(e){
      await execP(convertCmd2, { timeout: 120000 });
    }

    // check output
    const outExists = await fs.access(job.outputPath).then(()=>true).catch(()=>false);
    if(!outExists){
      job.status = 'error';
      job.error = 'output-not-found';
      job.finishedAt = new Date().toISOString();
      const outFile = path.join(jobsError, path.basename(jobFile));
      await fs.writeFile(outFile, JSON.stringify(job));
      console.error('Conversion failed for', job.id);
      return;
    }

    job.status = 'done';
    job.finishedAt = new Date().toISOString();
    const doneFile = path.join(jobsDone, path.basename(jobFile));
    await fs.writeFile(doneFile, JSON.stringify(job));
    console.log('Job done', job.id);

    // optional: cleanup input file after done
    try{ await fs.unlink(job.inputPath).catch(()=>{}); }catch(e){}

  }catch(err){
    console.error('Worker error processing', jobFile, err);
    // move to error folder with details
    try{
      const raw = await fs.readFile(jobFile, 'utf8');
      const job = JSON.parse(raw);
      job.status = 'error';
      job.error = err.message;
      job.finishedAt = new Date().toISOString();
      const outFile = path.join(jobsError, path.basename(jobFile));
      await fs.writeFile(outFile, JSON.stringify(job));
    }catch(e){
      console.error('Failed to write error job file', e);
    }
  }
}

async function runLoop(){
  await ensureDirs();
  console.log('Worker started, polling for jobs...');
  while(true){
    try{
      const jobPath = await pickJob();
      if(jobPath){
        await processJob(jobPath);
        // remove processing file if still present
        try{ await fs.unlink(jobPath).catch(()=>{}); }catch(e){}
      } else {
        await sleep(1000);
      }
    }catch(err){
      console.error('Worker loop error', err);
      await sleep(2000);
    }
  }
}

runLoop();

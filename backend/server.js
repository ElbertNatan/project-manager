const express = require('express');
const fs = require('fs');
const cors = require('cors');
const path = require('path');
const app = express();

app.use(cors());
app.use(express.json());

const readFile = f=>{
 let p=path.join(__dirname,'data',f);
 if(!fs.existsSync(p)) fs.writeFileSync(p,'[]');
 return JSON.parse(fs.readFileSync(p));
};

const writeFile = (f,d)=>fs.writeFileSync(path.join(__dirname,'data',f),JSON.stringify(d,null,2));

app.post('/login',(req,res)=>{
 let u=readFile('users.txt').find(x=>x.email==req.body.email&&x.senha==req.body.senha);
 u?res.json(u):res.status(401).send();
});

app.get('/tasks',(req,res)=>res.json(readFile('tasks.txt')));

app.post('/tasks',(req,res)=>{
 let t=readFile('tasks.txt');
 let n={id:Date.now(),titulo:req.body.titulo,status:req.body.status||'todo'};
 t.push(n); writeFile('tasks.txt',t); res.json(n);
});

app.put('/tasks/:id',(req,res)=>{
 let t=readFile('tasks.txt');
 let task=t.find(x=>x.id==req.params.id);
 if(task){task.status=req.body.status;writeFile('tasks.txt',t);res.json(task);}
 else res.status(404).send();
});

app.listen(3000,()=>console.log("rodando"));

import {Pool} from 'pg';
import dotenv from 'dotenv';
dotenv.config();

if(!process.env.DATABASE_URL){
    throw new Error("❌ DATABASE_URL environmental variable is missing!");
    }
    export const pool=new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 2000,
    })
    pool.on('connect',() =>{
        console.log('⚡[database]:Shared connection pooled slot acquired safely.');
    })
    pool.on('error',(err) =>{
        console.log('❌ [Database Error]:Unexpected failure on idle client',err);
    
    });
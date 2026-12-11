import assert from 'node:assert/strict';
import {test} from 'node:test';
import {File} from 'node:buffer';
import {createStore} from '../src/model.mjs';
import {importReports} from '../src/imports.mjs';
import {textPdfBytes,behaviorPdfBytes} from './helpers/import-fixtures.mjs';

test('a non-PCC PDF names the file and expected report, retaining the template diagnosis for support',async()=>{
  const store=createStore(),before=JSON.stringify(store);
  const file=new File([textPdfBytes(['Synthetic unrelated report'])],'Falls Report.pdf',{type:'application/pdf'});
  await assert.rejects(importReports(store,{behaviors:[file]}),error=>{
    assert.equal(error.message,"Falls Report.pdf isn't a Behavior Monitoring and Interventions report.");
    assert.match(error.detail,/Page 1:.*65-column/);
    assert.equal(error.cause.message,error.detail);
    return true;
  });
  assert.equal(JSON.stringify(store),before);
});

test('non-PDF selections and junk Orders have file-specific messages rather than technical headers',async()=>{
  for(const [family,name,expected,technical]of[
    ['behaviors','Test note.txt',"Test note.txt isn't a Behavior Monitoring and Interventions report.",/Choose Behavior Monitoring/],
    ['prn','Test note.txt',"Test note.txt isn't a PRN Medication Audit report.",/Choose PRN/],
    ['orders','Test orders.csv',"Test orders.csv isn't an Order Listing report.",/building name was not found/],
  ]){
    const store=createStore(),before=JSON.stringify(store);
    await assert.rejects(importReports(store,{[family]:[new File(['not a report'],name)]}),error=>{
      assert.equal(error.message,expected);assert.match(error.detail,technical);return true;
    });
    assert.equal(JSON.stringify(store),before);
  }
});

test('the last failed file is named and a mixed valid/invalid batch remains atomic',async()=>{
  const store=createStore(),before=JSON.stringify(store);
  const good=new File([behaviorPdfBytes()],'Test valid.pdf');
  const bad=new File(['not a PDF'],'Test <bad> & report.txt');
  await assert.rejects(importReports(store,{behaviors:[good,bad]}),error=>{
    assert.equal(error.message,"Test <bad> & report.txt isn't a Behavior Monitoring and Interventions report.");
    assert.match(error.detail,/Choose Behavior Monitoring/);return true;
  });
  assert.equal(JSON.stringify(store),before);
});

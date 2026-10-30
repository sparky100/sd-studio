import os
import psycopg2, json, uuid
c=psycopg2.connect(host=os.environ.get('PGHOST','/tmp'),port=int(os.environ.get('PGPORT','5544')),user='postgres',dbname='t'); c.autocommit=True
cur=c.cursor()
cur.execute("grant all on all tables in schema public to authenticated; grant execute on all functions in schema public to authenticated")
U={n:str(uuid.uuid4()) for n in ['owner','editor','viewer','stranger','removed']}
E={n:n+'@x.test' for n in U}
for n in U: cur.execute("insert into auth.users values (%s,%s) on conflict do nothing",(U[n],E[n]))
M=str(uuid.uuid4()); M2=str(uuid.uuid4())
cur.execute("insert into sd_models(id,user_id,name) values (%s,%s,'m'),(%s,%s,'other')",(M,U['owner'],M2,U['owner']))
cur.execute("insert into sd_model_collaborators(model_id,invited_by,invited_email,role) values (%s,%s,%s,'editor'),(%s,%s,%s,'viewer')",(M,U['owner'],E['editor'],M,U['owner'],E['viewer']))
def as_(n,sql,args=()):
    cur.execute("reset role"); cur.execute("select set_config('request.jwt.claims',%s,false)",(json.dumps({'sub':U[n],'email':E[n]}),))
    cur.execute("set role authenticated")
    try:
        cur.execute(sql,args); rc=cur.rowcount
        try: return ('ok',cur.fetchall())
        except psycopg2.ProgrammingError: return ('ok',rc)
    except Exception as e:
        return ('err',str(e).splitlines()[0])
fails=0
def check(label,got,want):
    global fails
    g = got if isinstance(got,str) else got[0]
    ok = g==want
    if not ok: fails+=1
    print(('PASS' if ok else 'FAIL'),label,'->',got if not ok else got[0])
ins="insert into sd_model_comments(model_id,parent_id,author_id,author_email,anchor_type,anchor_id,anchor_label,kind,body) values (%s,%s,%s,%s,%s,%s,%s,%s,%s) returning id"
def add(n,model=M,parent=None,kind='comment',atype='assumption',aid='as_1',body='hi',author=None,email='forged@x'):
    return as_(n,ins,(model,parent,author or U[n],email,atype,aid,'Label',kind,body))
roots={}
for n in ['owner','editor','viewer']:
    r=add(n,kind='challenge'); check(f'{n} can start a challenge',r,'ok'); roots[n]=r[1][0][0]
check('stranger cannot comment',add('stranger'),'err')
r=add('viewer',author=U['owner']); check('forged author is overwritten with the session user',('ok' if r[0]=='ok' and as_('owner',"select author_id from sd_model_comments where id=%s",(r[1][0][0],))[1][0][0]==U['viewer'] else 'bad'),'ok')
# identity forced from session
as_('viewer',"select 1")
r=as_('viewer',"select author_id,author_email,status from sd_model_comments where id=%s",(roots['viewer'],))
check('author email forced from jwt',('ok' if r[1][0][1]==E['viewer'] and r[1][0][0]==U['viewer'] else 'bad'),'ok')
check('stranger cannot read',('ok' if as_('stranger',"select id from sd_model_comments")[1]==[] else 'bad'),'ok')
check('viewer reads all',('ok' if len(as_('viewer',"select id from sd_model_comments")[1])==4 else 'bad'),'ok')
# reply
rep=add('viewer',parent=roots['owner'],atype='variable',aid='zzz'); check('viewer can reply',rep,'ok')
r=as_('owner',"select anchor_type,anchor_id from sd_model_comments where id=%s",(rep[1][0][0],))
check('reply inherits anchor',('ok' if r[1][0]==('assumption','as_1') else 'bad'),'ok')
check('reply to a reply refused',add('viewer',parent=rep[1][0][0]),'err')
check('challenge as reply refused',add('viewer',parent=roots['owner'],kind='challenge'),'err')
# edit
check('author edits own text',as_('viewer',"update sd_model_comments set body='edited' where id=%s returning edited_at",(roots['viewer'],)),'ok')
r=as_('owner',"update sd_model_comments set body='hijack' where id=%s",(roots['viewer'],)); check('owner cannot edit others text',r,'err')
check('editor cannot edit others text',as_('editor',"update sd_model_comments set body='x' where id=%s",(roots['viewer'],)),'err')
check('cannot change anchor',as_('viewer',"update sd_model_comments set anchor_id='x' where id=%s",(roots['viewer'],)),'err')
check('cannot change author',as_('viewer',"update sd_model_comments set author_id=%s where id=%s",(U['owner'],roots['viewer'])),'err')
# resolve
check('viewer cannot resolve others thread',('ok' if as_('viewer',"update sd_model_comments set status='resolved' where id=%s",(roots['owner'],))[1]==0 else 'bad'),'ok')
check('author resolves own thread',as_('viewer',"update sd_model_comments set status='resolved' where id=%s",(roots['viewer'],)),'ok')
r=as_('viewer',"select resolved_by,resolved_at is not null from sd_model_comments where id=%s",(roots['viewer'],))
check('resolved_by set by db',('ok' if r[1][0]==(U['viewer'],True) else 'bad'),'ok')
check('editor resolves any thread',as_('editor',"update sd_model_comments set status='resolved' where id=%s",(roots['owner'],)),'ok')
check('owner reopens',as_('owner',"update sd_model_comments set status='open' where id=%s",(roots['owner'],)),'ok')
check('cannot forge resolved_by',as_('editor',"update sd_model_comments set resolved_by=%s where id=%s",(U['owner'],roots['editor'])),'ok')
r=as_('owner',"select resolved_by from sd_model_comments where id=%s",(roots['editor'],)); check('forged resolved_by ignored',('ok' if r[1][0][0] is None else 'bad'),'ok')
check('reply cannot be resolved',as_('owner',"update sd_model_comments set status='resolved' where id=%s",(rep[1][0][0],)),'err')
# delete
check('viewer cannot delete others',('ok' if as_('viewer',"delete from sd_model_comments where id=%s",(roots['owner'],))[1]==0 else 'bad'),'ok')
check('editor cannot delete others',('ok' if as_('editor',"delete from sd_model_comments where id=%s",(roots['viewer'],))[1]==0 else 'bad'),'ok')
check('author deletes own',('ok' if as_('editor',"delete from sd_model_comments where id=%s",(roots['editor'],))[1]==1 else 'bad'),'ok')
check('owner deletes thread',('ok' if as_('owner',"delete from sd_model_comments where id=%s",(roots['owner'],))[1]==1 else 'bad'),'ok')
r=as_('owner',"select count(*) from sd_model_comments where parent_id=%s",(roots['owner'],)); check('replies cascade',('ok' if r[1][0][0]==0 else 'bad'),'ok')
# removed collaborator
cur.execute("reset role"); cur.execute("delete from sd_model_collaborators where invited_email=%s",(E['viewer'],))
check('removed viewer cannot read',('ok' if as_('viewer',"select id from sd_model_comments")[1]==[] else 'bad'),'ok')
check('removed viewer cannot edit own',('ok' if as_('viewer',"update sd_model_comments set body='z' where id=%s",(roots['viewer'],))[1]==0 else 'bad'),'ok')
check('removed viewer cannot delete own',('ok' if as_('viewer',"delete from sd_model_comments where id=%s",(roots['viewer'],))[1]==0 else 'bad'),'ok')
check('removed viewer cannot comment',add('viewer'),'err')
# other model scoping
check('comment on other model by editor refused',add('editor',model=M2),'err')
# anon
cur.execute("reset role"); cur.execute("set role anon")
try: cur.execute("select * from sd_model_comments"); print('FAIL anon select',cur.fetchall()); fails+=1
except Exception as e: print('PASS anon blocked'); 
print('FAILS',fails)

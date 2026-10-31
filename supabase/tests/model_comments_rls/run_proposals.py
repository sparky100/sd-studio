# Row security for migration 021 (proposals). See README.md for the setup.
import os, json, uuid
import psycopg2
c = psycopg2.connect(host=os.environ.get('PGHOST', '/tmp'), port=int(os.environ.get('PGPORT', '5544')), user='postgres', dbname='t'); c.autocommit = True
cur = c.cursor()
cur.execute("grant all on all tables in schema public to authenticated; grant execute on all functions in schema public to authenticated")
U = {n: str(uuid.uuid4()) for n in ['owner', 'editor', 'viewer', 'stranger', 'removed']}
E = {n: n + '@x.test' for n in U}
for n in U: cur.execute("insert into auth.users values (%s,%s)", (U[n], E[n]))
M = str(uuid.uuid4()); M2 = str(uuid.uuid4())
cur.execute("insert into sd_models(id,user_id,name) values (%s,%s,'m'),(%s,%s,'other')", (M, U['owner'], M2, U['owner']))
cur.execute("insert into sd_model_collaborators(model_id,invited_by,invited_email,role) values (%s,%s,%s,'editor'),(%s,%s,%s,'viewer'),(%s,%s,%s,'viewer')",
            (M, U['owner'], E['editor'], M, U['owner'], E['viewer'], M, U['owner'], E['removed']))

def as_(n, sql, args=()):
    cur.execute("reset role"); cur.execute("select set_config('request.jwt.claims',%s,false)", (json.dumps({'sub': U[n], 'email': E[n]}),))
    cur.execute("set role authenticated")
    try:
        cur.execute(sql, args); rc = cur.rowcount
        try: return ('ok', cur.fetchall())
        except psycopg2.ProgrammingError: return ('ok', rc)
    except Exception as e:
        return ('err', str(e).splitlines()[0])

fails = 0
def check(label, ok):
    global fails
    if not ok: fails += 1
    print('PASS' if ok else 'FAIL', label)

def propose(n, model=M, **kw):
    f = dict(proposed_by=U[n], proposal_status='open', base_row_version=3); f.update(kw)
    return as_(n, "insert into sd_scenarios(model_id,user_id,name,overrides,description,proposed_by,proposal_status,base_row_version) values (%s,%s,'p','{\"k\":1}','why',%s,%s,%s) returning id",
               (model, U[n], f['proposed_by'], f['proposal_status'], f['base_row_version']))
def plain(n, model=M):
    return as_(n, "insert into sd_scenarios(model_id,user_id,name) values (%s,%s,'s') returning id", (model, U[n]))
ok = lambda r: r[0] == 'ok'
err = lambda r: r[0] == 'err'
# A write the policies hide from the caller touches no rows instead of raising.
denied = lambda r: r[0] == 'err' or r[1] == 0
def admin(sql, args=()):
    cur.execute("reset role"); cur.execute(sql, args)

# Who can open a proposal
pv = propose('viewer'); check('viewer can propose', ok(pv))
pe = propose('editor'); check('editor can propose', ok(pe))
po = propose('owner'); check('owner can propose', ok(po))
check('stranger cannot propose', err(propose('stranger')))
admin("delete from sd_model_collaborators where invited_email=%s", (E['removed'],))
check('removed collaborator cannot propose', err(propose('removed')))
check('cannot propose on a model you have no access to', err(propose('viewer', model=M2)))
check('cannot open a proposal as someone else', err(propose('viewer', proposed_by=U['owner'])))
check('cannot open a proposal already adopted', err(propose('viewer', proposal_status='adopted')))
check('proposer email recorded from the session',
      as_('owner', "select proposed_by_email from sd_scenarios where id=%s", (pv[1][0][0],))[1][0][0] == E['viewer'])

# Ordinary scenarios
check('viewer cannot add an ordinary scenario', err(plain('viewer')))
check('stranger cannot attach a scenario to someone else\'s model', err(plain('stranger')))
check('editor can add an ordinary scenario', ok(plain('editor')))
check('owner can add an ordinary scenario', ok(plain('owner')))

# Visibility
check('owner sees the viewer\'s proposal', len(as_('owner', "select id from sd_scenarios where id=%s", (pv[1][0][0],))[1]) == 1)
check('owner sees everything on the model', len(as_('owner', "select id from sd_scenarios")[1]) == 5)
check('viewer reads the model\'s scenarios', len(as_('viewer', "select id from sd_scenarios")[1]) == 5)
check('stranger reads nothing', as_('stranger', "select id from sd_scenarios")[1] == [])

# Deciding
vid = pv[1][0][0]
check('proposer cannot adopt their own proposal', err(as_('viewer', "update sd_scenarios set proposal_status='adopted' where id=%s", (vid,))))
check('proposer cannot set a decision note', err(as_('viewer', "update sd_scenarios set decision_note='fine' where id=%s", (vid,))))
check('editor cannot decide', err(as_('editor', "select decide_proposal(%s,'adopted')", (vid,))))
check('viewer cannot decide', err(as_('viewer', "select decide_proposal(%s,'adopted')", (vid,))))
check('stranger cannot decide', err(as_('stranger', "select decide_proposal(%s,'adopted')", (vid,))))
check('owner cannot decide with a nonsense status', err(as_('owner', "select decide_proposal(%s,'maybe')", (vid,))))
check('owner cannot decide an ordinary scenario',
      err(as_('owner', "select decide_proposal((select id from sd_scenarios where proposal_status is null limit 1),'adopted')")))
check('owner declines with a note', ok(as_('owner', "select decide_proposal(%s,'declined','not now')", (vid,))))
r = as_('owner', "select proposal_status,decided_by,decision_note,decided_at is not null from sd_scenarios where id=%s", (vid,))[1][0]
check('decision recorded by the database', r == ('declined', U['owner'], 'not now', True))
check('a decided proposal cannot be decided again', err(as_('owner', "select decide_proposal(%s,'adopted')", (vid,))))
check('a decided proposal is frozen for its author', err(as_('viewer', "update sd_scenarios set name='x' where id=%s", (vid,))))
check('nobody else can adopt a proposal by a plain update', denied(as_('viewer', "update sd_scenarios set proposal_status='adopted' where id=%s", (pe[1][0][0],))))
check('...and it is still open', as_('owner', "select proposal_status from sd_scenarios where id=%s", (pe[1][0][0],))[1][0][0] == 'open')

# Withdrawing
eid = pe[1][0][0]
check('author edits their open proposal', ok(as_('editor', "update sd_scenarios set overrides='{\"k\":2}' where id=%s", (eid,))))
check('author cannot change the base version', err(as_('editor', "update sd_scenarios set base_row_version=99 where id=%s", (eid,))))
check('author cannot reassign it', err(as_('editor', "update sd_scenarios set proposed_by=%s where id=%s", (U['owner'], eid))))
check('someone else cannot withdraw it', denied(as_('viewer', "update sd_scenarios set proposal_status='withdrawn' where id=%s", (eid,))))
check('author withdraws their own', ok(as_('editor', "update sd_scenarios set proposal_status='withdrawn' where id=%s", (eid,))))
check('a withdrawn proposal cannot be reopened', err(as_('editor', "update sd_scenarios set proposal_status='open' where id=%s", (eid,))))
check('a withdrawn proposal cannot be adopted', err(as_('owner', "select decide_proposal(%s,'adopted')", (eid,))))

# Ordinary scenarios stay ordinary
sid = plain('editor')[1][0][0]
check('an ordinary scenario cannot become a proposal', err(as_('editor', "update sd_scenarios set proposal_status='open', proposed_by=%s where id=%s", (U['editor'], sid))))
check('editors still edit their own ordinary scenarios', ok(as_('editor', "update sd_scenarios set name='renamed' where id=%s", (sid,))))

# Deleting
check('proposer cannot delete a decided proposal', err(as_('viewer', "delete from sd_scenarios where id=%s", (vid,))))
# The owner is not the scenario's user_id, so 001's policy hides the row from delete; the owner declines or adopts rather than deleting.
check('owner cannot delete a collaborator\'s proposal outright', denied(as_('owner', "delete from sd_scenarios where id=%s", (vid,))))
adopt = propose('viewer')[1][0][0]
check('owner adopts', ok(as_('owner', "select decide_proposal(%s,'adopted')", (adopt,))))
check('proposer cannot delete the adopted record', err(as_('viewer', "delete from sd_scenarios where id=%s", (adopt,))))
op = propose('viewer')[1][0][0]
check('proposer can delete their own open proposal', as_('viewer', "delete from sd_scenarios where id=%s", (op,))[1] == 1)

# Removed collaborator
rem = propose('viewer')[1][0][0]
admin("delete from sd_model_collaborators where invited_email=%s", (E['viewer'],))
check('removed viewer cannot withdraw', denied(as_('viewer', "update sd_scenarios set proposal_status='withdrawn' where id=%s", (rem,))))
check('removed viewer reads only their own old rows', {r[0] for r in as_('viewer', "select user_id from sd_scenarios")[1]} <= {U['viewer']})
print('FAILS', fails)

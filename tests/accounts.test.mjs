import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../src/worker.mjs";
function setup() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              return {
                meta: { changes: Number(db.prepare(sql).run(...args).changes) },
              };
            },
            async first() {
              return db.prepare(sql).get(...args);
            },
          };
        },
        async first() {
          return db.prepare(sql).get();
        },
      };
    },
  };
  const env = {
    DB,
    SESSION_SECRET: "test-secret-long-enough-not-for-production",
    ADMIN_PASSWORD: "test-administrator-password",
  };
  return {
    db,
    async call(path, data, token) {
      let r = await worker.fetch(
        new Request("https://example.test/api/" + path, {
          method: data ? "POST" : "GET",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: "Bearer " + token } : {}),
          },
          ...(data ? { body: JSON.stringify(data) } : {}),
        }),
        env,
      );
      return { status: r.status, ...(await r.json()) };
    },
  };
}
test("admin login with only two secrets; one-use invitations; permissions; password change and reset revoke sessions", async () => {
  let { call, db } = setup();
  let admin = await call("login", {
    account: "admin",
    password: "test-administrator-password",
  });
  assert.equal(admin.status, 200);
  let a = admin.token;
  assert.equal((await call("state", null, a)).status, 200);
  assert.equal(
    (await call("accounts", null, a)).accounts.every((x) => !x.active),
    true,
  );
  assert.equal(
    (await call("login", { account: 1, password: "a-long-test-password" }))
      .status,
    401,
  );
  let inv = await call("invite", { team: 1 }, a);
  assert.equal(inv.status, 200);
  assert.equal(
    (
      await call("register", {
        team: 2,
        invite: inv.invite,
        password: "a-long-test-password",
      })
    ).status,
    400,
  );
  let reg = await call("register", {
    team: 1,
    invite: inv.invite,
    password: "a-long-test-password",
  });
  assert.equal(reg.status, 200);
  assert.equal(
    (
      await call("register", {
        team: 1,
        invite: inv.invite,
        password: "a-long-test-password",
      })
    ).status,
    400,
  );
  assert.equal((await call("invite", { team: 2 }, reg.token)).status, 403);
  assert.equal((await call("accounts", null, reg.token)).status, 403);
  assert.equal((await call("state", null, reg.token)).actor.team, 1);
  assert.equal((await call("accounts", null, a)).accounts[0].active, true);
  let row = db.prepare("SELECT * FROM manager_accounts WHERE team=1").get();
  assert.notEqual(row.password_hash, "a-long-test-password");
  assert.equal(row.invite_hash, null);
  let login = await call("login", {
    account: 1,
    password: "a-long-test-password",
  });
  assert.equal(login.status, 200);
  let changed = await call(
    "password",
    { current: "a-long-test-password", password: "a-new-test-password" },
    login.token,
  );
  assert.equal(changed.status, 200);
  assert.equal((await call("state", null, login.token)).status, 401);
  assert.equal(
    (await call("login", { account: 1, password: "a-long-test-password" }))
      .status,
    401,
  );
  let reset = await call("invite", { team: 1 }, a);
  assert.equal((await call("state", null, changed.token)).status, 200);
  let r = await call("register", {
    team: 1,
    invite: reset.invite,
    password: "another-long-password",
  });
  assert.equal(r.status, 200);
  assert.equal((await call("state", null, changed.token)).status, 401);
  assert.equal((await call("state", null, r.token)).status, 200);
});
test("invitation expiry, replacement, and login throttling", async () => {
  let { call, db } = setup();
  let a = (
    await call("login", {
      account: "admin",
      password: "test-administrator-password",
    })
  ).token;
  let one = await call("invite", { team: 2 }, a);
  let two = await call("invite", { team: 2 }, a);
  assert.equal(
    (
      await call("register", {
        team: 2,
        invite: one.invite,
        password: "another-long-password",
      })
    ).status,
    400,
  );
  db.prepare("UPDATE manager_accounts SET invite_expires=0 WHERE team=2").run();
  assert.equal(
    (
      await call("register", {
        team: 2,
        invite: two.invite,
        password: "another-long-password",
      })
    ).status,
    400,
  );
  for (let i = 0; i < 10; i++)
    assert.equal(
      (await call("login", { account: 4, password: "invalid" })).status,
      401,
    );
  assert.equal(
    (await call("login", { account: 4, password: "invalid" })).status,
    429,
  );
});

// Regression: runtime configuration failure occurs before database or password checks.
test("runtime secret diagnostics are precise, fail closed and never disclose secret values", async () => {
  const good = {
    ADMIN_PASSWORD: "test-administrator-password",
    SESSION_SECRET: "test-session-secret-long-enough-not-for-production",
  };
  const cases = [
    [{}, ["ADMIN_PASSWORD is missing", "SESSION_SECRET is missing"]],
    [{ ...good, ADMIN_PASSWORD: undefined }, ["ADMIN_PASSWORD is missing"]],
    [{ ...good, SESSION_SECRET: undefined }, ["SESSION_SECRET is missing"]],
    [
      { ...good, ADMIN_PASSWORD: "private-short" },
      ["ADMIN_PASSWORD must contain at least 16"],
    ],
    [
      { ...good, SESSION_SECRET: "private-short" },
      ["SESSION_SECRET must contain at least 32"],
    ],
    [
      { ...good, SESSION_SECRET: { length: 64 } },
      ["SESSION_SECRET is not a text secret"],
    ],
    [
      { ...good, ADMIN_PASSWORD: "x".repeat(257) },
      ["ADMIN_PASSWORD must contain no more than 256"],
    ],
  ];
  for (const [env, expected] of cases) {
    const r = await worker.fetch(
      new Request("https://example.test/api/login", {
        method: "POST",
        body: JSON.stringify({
          account: "admin",
          password: good.ADMIN_PASSWORD,
        }),
      }),
      {
        ...env,
        DB: {
          prepare() {
            throw Error("Database must not be called");
          },
        },
      },
    );
    assert.equal(r.status, 503);
    const j = await r.json();
    assert.equal(j.version, "0.2.19");
    assert.equal(j.code, "RUNTIME_CONFIGURATION");
    for (const msg of expected) assert.ok(j.error.includes(msg));
    for (const value of [
      good.ADMIN_PASSWORD,
      good.SESSION_SECRET,
      "private-short",
    ])
      assert.ok(!JSON.stringify(j).includes(value));
  }
});

test('private shortlist saved in D1, visible only to owner, omitted from admin backup and preserved on restore', async () => {
  const {call}=setup();
  const a=(await call('login',{account:'admin',password:'test-administrator-password'})).token;
  const create=await call('action',{type:'addPlayer',name:'Test Batter',country:'AUS',role:'Batter'},a);
  const id=create.state.players[0].id;
  async function manager(team){const invite=await call('invite',{team},a);return (await call('register',{team,invite:invite.invite,password:'a-long-test-password'})).token;}
  const t1=await manager(1),t2=await manager(2);
  const saved=await call('action',{type:'shortlist',player:id,selected:true,team:2},t1);
  assert.equal(saved.status,200);assert.deepEqual(saved.state.myShortlist,[id]);
  assert.deepEqual((await call('state',null,t1)).state.myShortlist,[id]);
  const other=await call('state',null,t2);assert.deepEqual(other.state.myShortlist,[]);assert.ok(!('shortlists' in other.state));
  const backup=await call('export',null,a);assert.ok(!('shortlists' in backup.state));
  const restored=await call('restore',{backup},a);assert.equal(restored.status,200);assert.deepEqual((await call('state',null,t1)).state.myShortlist,[id]);
});

test('authenticated manager rename changes only own display name after completed draft, keeps existing session', async () => {
  const {call,db}=setup();
  const a=(await call('login',{account:'admin',password:'test-administrator-password'})).token;
  const inv=await call('invite',{team:4},a);
  const m=(await call('register',{team:4,invite:inv.invite,password:'a-long-mitch-password'})).token;
  const action=(data,token)=>call('action',data,token);
  assert.equal((await action({type:'teamNames',names:['Ben','Rodney','Matt','Mitch']},a)).status,200);
  assert.equal((await action({type:'renameTeam',team:4,name:'Red XI'},m)).status,400);
  await action({type:'commissionerPermissions',team:4,permissions:['draft']},a);
  // Complete a real draft over the authenticated API.
  for(let i=0;i<24;i++)assert.equal((await action({type:'addPlayer',name:'Player '+i,country:'AUS',role:i<12?'Batter':'Bowler'},a)).status,200);
  let r=await action({type:'startDraft'},a);assert.equal(r.status,200);
  for(let i=0;i<24;i++){
    const round=Math.floor(i/4), t=round%2?4-i%4:1+i%4;
    const p=r.state.players.find(p=>p.role===(round%2?'Bowler':'Batter')&&!r.state.draft.picks.some(x=>x.player===p.id));
    r=await action({type:'pick',team:t,player:p.id},a);assert.equal(r.status,200);
  }
  assert.equal(r.state.draft.status,'complete');
  assert.equal((await action({type:'renameTeam',team:1,name:'Stolen'},m)).status,400);
  assert.equal((await action({type:'teamNames',names:['A','B','C','D']},m)).status,400);
  const before=await call('state',null,m);
  const renamed=await action({type:'renameTeam',team:4,name:'Red XI'},m);assert.equal(renamed.status,200);assert.equal(renamed.state.teams[3].name,'Red XI');assert.deepEqual(renamed.state.draft,before.state.draft);assert.deepEqual(renamed.actor,before.actor);
  assert.equal((await call('state',null,m)).state.teams[3].name,'Red XI');
  const login=await call('login',{account:4,password:'a-long-mitch-password'});assert.equal(login.status,200);
});

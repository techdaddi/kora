"""Run against the new KORA project with public environment variables."""
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4
import os,requests
base=os.environ['VITE_SUPABASE_URL']+'/rest/v1/'
headers={'apikey':os.environ['VITE_SUPABASE_PUBLISHABLE_KEY']}
room=str(uuid4())
a,b=str(uuid4()),str(uuid4())
def play(tok,act='sync',gid=None,slot=None):
    r=requests.post(base+'rpc/play',headers=headers,timeout=25,json=dict(p_room=room,p_token=tok,p_action=act,p_id=gid,p_slot=slot))
    r.raise_for_status()
    return r.json()
def arena():
    r=requests.get(base+'arena',headers=headers,params={'room':'eq.'+room},timeout=25)
    r.raise_for_status()
    row,=r.json()
    return row
with ThreadPoolExecutor(6) as pool:
    joins=list(pool.map(play,[a,b,a,b]))
    gid=joins[0]['id']
    assert all(x['id']==gid for x in joins)
    assert arena()['paired']
    first=play(a,'pick',gid,1)
    assert first['mine']==first['hand'][0]
    assert play(b)['partner'] and not play(b)['reveal']
    assert arena()['reveal'] is None
    replies=list(pool.map(lambda t:play(t,'pick',gid,2),[b,b,a,b]))
    result=arena()
    assert result['won']==(result['reveal'][0]==result['reveal'][1])
    assert play(a)['mine']==first['mine']
    assert play(b)['won']==result['won']
    assert arena()['changed']==result['changed']
    print('PASS',gid,room)

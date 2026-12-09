import json

with open(r'C:\Users\sri kanisha engineer\.gemini\antigravity\brain\7c20accb-66ed-483a-8047-6f1344cad316\.system_generated\logs\transcript.jsonl', 'r', encoding='utf-8') as f:
    for line in f:
        obj = json.loads(line)
        step = obj.get('step_index', 0)
        if 5916 <= step <= 5945:
            if obj.get('type') == 'PLANNER_RESPONSE':
                print(f"STEP {step} THINK: {obj.get('thinking', '')[:300]}")
            elif 'tool_calls' in obj:
                for tc in obj['tool_calls']:
                    print(f"STEP {step} TOOL: {tc.get('name')} {tc.get('args')}")
            elif obj.get('type') == 'USER_INPUT':
                print(f"STEP {step} USER: {obj.get('content')[:200]}")

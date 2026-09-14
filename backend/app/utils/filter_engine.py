import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("filter_engine")


def get_nested_value(data: Any, path: str) -> Any:
    """
    Extracts a value from nested dictionaries/lists using dot notation.
    Supports keys like 'status', 'user.email', 'payload.order.amount', 'items.0.price'.
    """
    if not isinstance(data, dict) or not path:
        return None

    # Strip optional prefixes like 'payload.', 'body.' if the user wrote them
    normalized_path = path.strip()
    if normalized_path.startswith("payload."):
        normalized_path = normalized_path[len("payload."):]
    elif normalized_path.startswith("body."):
        normalized_path = normalized_path[len("body."):]

    keys = normalized_path.split(".")
    current = data

    for key in keys:
        if isinstance(current, dict):
            if key in current:
                current = current[key]
            else:
                return None
        elif isinstance(current, list):
            try:
                idx = int(key)
                if 0 <= idx < len(current):
                    current = current[idx]
                else:
                    return None
            except ValueError:
                return None
        else:
            return None

    return current


def _to_float_if_possible(val: Any) -> Optional[float]:
    if val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def evaluate_single_rule(
    rule: Dict[str, Any],
    payload: Dict[str, Any],
    headers: Optional[Dict[str, Any]] = None,
    query_params: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, str]:
    """
    Evaluates a single filter rule against payload, headers, or query params.
    Rule format:
    {
        "scope": "body" | "headers" | "query",
        "property": "status",
        "operator": "equals",
        "value": "paid"
    }
    """
    scope = (rule.get("scope") or "body").strip().lower()
    prop = (rule.get("property") or "").strip()
    operator = (rule.get("operator") or "equals").strip().lower()
    expected_value = rule.get("value")

    if not prop:
        return True, "Empty property rule passed"

    # Extract actual value based on scope
    actual_value = None
    if scope == "headers" or prop.lower().startswith("headers."):
        header_key = prop.split(".", 1)[1].lower() if prop.lower().startswith("headers.") else prop.lower()
        if headers:
            for k, v in headers.items():
                if k.lower() == header_key:
                    actual_value = v
                    break
    elif scope == "query" or prop.lower().startswith("query."):
        query_key = prop.split(".", 1)[1].lower() if prop.lower().startswith("query.") else prop.lower()
        if query_params:
            for k, v in query_params.items():
                if k.lower() == query_key:
                    actual_value = v
                    break
    else:
        actual_value = get_nested_value(payload, prop)

    # 1. Existence / Null / Empty checks
    if operator in ("is_empty", "empty"):
        is_empty = actual_value is None or actual_value == "" or actual_value == [] or actual_value == {}
        return is_empty, f"Expected '{prop}' to be empty, got '{actual_value}'" if not is_empty else "Passed"

    if operator in ("is_not_empty", "not_empty"):
        is_not_empty = actual_value is not None and actual_value != "" and actual_value != [] and actual_value != {}
        return is_not_empty, f"Expected '{prop}' to not be empty, got '{actual_value}'" if not is_not_empty else "Passed"

    if operator in ("exists", "$exist", "exist"):
        exists = actual_value is not None
        return exists, f"Expected '{prop}' to exist in {scope}" if not exists else "Passed"

    if operator in ("not_exists", "does_not_exist", "missing"):
        is_missing = actual_value is None
        return is_missing, f"Expected '{prop}' to be absent/missing, but found '{actual_value}'" if not is_missing else "Passed"

    if operator in ("is_null", "null"):
        is_null = actual_value is None
        return is_null, f"Expected '{prop}' to be null, got '{actual_value}'" if not is_null else "Passed"

    if operator in ("is_not_null", "not_null"):
        not_null = actual_value is not None
        return not_null, f"Expected '{prop}' to not be null" if not not_null else "Passed"

    if operator in ("is_true", "true"):
        passed = actual_value is True or str(actual_value).strip().lower() in ("true", "1")
        return passed, f"Expected '{prop}' to be true, got '{actual_value}'" if not passed else "Passed"

    if operator in ("is_false", "false"):
        passed = actual_value is False or str(actual_value).strip().lower() in ("false", "0")
        return passed, f"Expected '{prop}' to be false, got '{actual_value}'" if not passed else "Passed"

    if operator in ("is_type", "type_is", "typeof"):
        target_type = str(expected_value or "").strip().lower()
        if target_type in ("string", "str"):
            passed = isinstance(actual_value, str)
        elif target_type in ("number", "num", "float", "int", "integer"):
            passed = isinstance(actual_value, (int, float)) and not isinstance(actual_value, bool)
        elif target_type in ("boolean", "bool"):
            passed = isinstance(actual_value, bool)
        elif target_type in ("array", "list"):
            passed = isinstance(actual_value, list)
        elif target_type in ("object", "dict"):
            passed = isinstance(actual_value, dict)
        else:
            passed = False
        return passed, f"Expected type of '{prop}' to be '{target_type}', got '{type(actual_value).__name__}'" if not passed else "Passed"

    # For value-based operators, if actual_value is None:
    if actual_value is None:
        if operator in ("not_equals", "neq", "!=", "not_contains", "not_in", "$neq"):
            return True, "Passed (actual value is None)"
        return False, f"Property '{prop}' does not exist in {scope}"

    # 2. Equality
    if operator in ("equals", "eq", "==", "$eq"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is not None and exp_num is not None:
            passed = act_num == exp_num
        else:
            passed = str(actual_value).strip().lower() == str(expected_value).strip().lower()
        return passed, f"Expected '{prop}' == '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    if operator in ("not_equals", "neq", "!=", "$neq"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is not None and exp_num is not None:
            passed = act_num != exp_num
        else:
            passed = str(actual_value).strip().lower() != str(expected_value).strip().lower()
        return passed, f"Expected '{prop}' != '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    # 3. Numeric Comparisons
    if operator in ("greater_than", "gt", ">", "$gt"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is None or exp_num is None:
            return False, f"Cannot evaluate '>': Property '{prop}' with value '{actual_value}' ({type(actual_value).__name__}) cannot be compared numerically with '{expected_value}'"
        passed = act_num > exp_num
        return passed, f"Expected '{prop}' > {exp_num}, got {act_num}" if not passed else "Passed"

    if operator in ("less_than", "lt", "<", "$lt"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is None or exp_num is None:
            return False, f"Cannot evaluate '<': Property '{prop}' with value '{actual_value}' ({type(actual_value).__name__}) cannot be compared numerically with '{expected_value}'"
        passed = act_num < exp_num
        return passed, f"Expected '{prop}' < {exp_num}, got {act_num}" if not passed else "Passed"

    if operator in ("greater_than_or_equal", "gte", ">=", "$gte"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is None or exp_num is None:
            return False, f"Cannot evaluate '>=': Property '{prop}' with value '{actual_value}' ({type(actual_value).__name__}) cannot be compared numerically with '{expected_value}'"
        passed = act_num >= exp_num
        return passed, f"Expected '{prop}' >= {exp_num}, got {act_num}" if not passed else "Passed"

    if operator in ("less_than_or_equal", "lte", "<=", "$lte"):
        act_num = _to_float_if_possible(actual_value)
        exp_num = _to_float_if_possible(expected_value)
        if act_num is None or exp_num is None:
            return False, f"Cannot evaluate '<=': Property '{prop}' with value '{actual_value}' ({type(actual_value).__name__}) cannot be compared numerically with '{expected_value}'"
        passed = act_num <= exp_num
        return passed, f"Expected '{prop}' <= {exp_num}, got {act_num}" if not passed else "Passed"

    # 4. String StartsWith / EndsWith
    if operator in ("starts_with", "startswith", "$startswith"):
        passed = str(actual_value).lower().startswith(str(expected_value).lower())
        return passed, f"Expected '{prop}' to start with '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    if operator in ("ends_with", "endswith", "$endswith"):
        passed = str(actual_value).lower().endswith(str(expected_value).lower())
        return passed, f"Expected '{prop}' to end with '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    # 5. Regex Matching
    if operator in ("regex", "matches_regex", "$regex"):
        try:
            pattern = re.compile(str(expected_value), re.IGNORECASE)
            passed = bool(pattern.search(str(actual_value)))
            return passed, f"Expected '{prop}' to match regex '{expected_value}', got '{actual_value}'" if not passed else "Passed"
        except re.error as e:
            return False, f"Invalid regex pattern '{expected_value}': {e}"

    # 6. String / Array containment
    if operator in ("contains", "contain"):
        if isinstance(actual_value, list):
            passed = any(str(expected_value).strip().lower() == str(item).strip().lower() for item in actual_value)
        else:
            passed = str(expected_value).strip().lower() in str(actual_value).strip().lower()
        return passed, f"Expected '{prop}' to contain '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    if operator in ("not_contains", "does_not_contain"):
        if isinstance(actual_value, list):
            passed = not any(str(expected_value).strip().lower() == str(item).strip().lower() for item in actual_value)
        else:
            passed = str(expected_value).strip().lower() not in str(actual_value).strip().lower()
        return passed, f"Expected '{prop}' to not contain '{expected_value}', got '{actual_value}'" if not passed else "Passed"

    # 7. IN List
    if operator in ("in", "is_in", "$in"):
        if isinstance(expected_value, list):
            candidates = [str(x).strip().lower() for x in expected_value]
        else:
            candidates = [x.strip().lower() for x in str(expected_value).split(",") if x.strip()]
        passed = str(actual_value).strip().lower() in candidates
        return passed, f"Expected '{prop}' to be in {candidates}, got '{actual_value}'" if not passed else "Passed"

    if operator in ("not_in", "is_not_in", "$nin"):
        if isinstance(expected_value, list):
            candidates = [str(x).strip().lower() for x in expected_value]
        else:
            candidates = [x.strip().lower() for x in str(expected_value).split(",") if x.strip()]
        passed = str(actual_value).strip().lower() not in candidates
        return passed, f"Expected '{prop}' to not be in {candidates}, got '{actual_value}'" if not passed else "Passed"

    return False, f"Unsupported operator '{operator}' for property '{prop}'"


def _matches_rule_schema(actual: Any, schema: Any) -> bool:
    if isinstance(schema, dict):
        if "$or" in schema:
            return any(_matches_rule_schema(actual, item) for item in schema["$or"])
        if "$and" in schema:
            return all(_matches_rule_schema(actual, item) for item in schema["$and"])
        if "$not" in schema:
            return not _matches_rule_schema(actual, schema["$not"])

        if not isinstance(actual, dict):
            return False
        for key, expected in schema.items():
            if key not in actual:
                if isinstance(expected, dict) and expected.get("$exist") is False:
                    continue
                return False
            value = actual[key]
            if isinstance(expected, dict) and any(str(op).startswith("$") for op in expected):
                for operator, operand in expected.items():
                    if operator == "$exist":
                        matched = True
                    elif operator == "$eq":
                        matched = value == operand
                    elif operator == "$neq":
                        matched = value != operand
                    elif operator == "$in":
                        matched = value in operand if isinstance(operand, list) else str(operand) in str(value)
                    elif operator == "$nin":
                        matched = value not in operand if isinstance(operand, list) else str(operand) not in str(value)
                    elif operator == "$gte":
                        matched = value >= operand
                    elif operator == "$gt":
                        matched = value > operand
                    elif operator == "$lte":
                        matched = value <= operand
                    elif operator == "$lt":
                        matched = value < operand
                    elif operator == "$startsWith":
                        matched = str(value).startswith(str(operand))
                    elif operator == "$endsWith":
                        matched = str(value).endswith(str(operand))
                    else:
                        matched = False
                    if not matched:
                        return False
            elif isinstance(value, list) and not isinstance(expected, list):
                if expected not in value:
                    return False
            elif isinstance(expected, dict):
                if not _matches_rule_schema(value, expected):
                    return False
            elif value != expected:
                return False
        return True

    if isinstance(actual, list) and not isinstance(schema, list):
        return schema in actual
    return actual == schema


def transform_payload(
    payload: Dict[str, Any],
    transform_config: Optional[Dict[str, Any]],
    headers: Optional[Dict[str, Any]] = None,
    event_context: Optional[Dict[str, Any]] = None,
) -> Tuple[Dict[str, Any], Dict[str, str]]:
    """
    EDS Enterprise Payload Transformation & Header Mutation Engine.
    Supports:
      - JSON String or Dict template mappings
      - Nested dict/list evaluation
      - Single-value and multi-token string interpolations:
        $body.field, body.field, {{body.field}}, $headers.key, $event_id, $timestamp
      - Outbound custom header injections
    Returns (transformed_payload, injected_headers)
    """
    if not transform_config or not transform_config.get("enabled", True):
        return payload, {}

    injected_headers: Dict[str, str] = {}
    import time
    from datetime import datetime, timezone
    
    now_iso = datetime.now(timezone.utc).isoformat()
    now_unix = int(time.time())
    ctx_event_id = (event_context or {}).get("event_id", "")
    ctx_event_type = (event_context or {}).get("event_type", "")

    if isinstance(transform_config.get("headers"), dict):
        for k, v in transform_config["headers"].items():
            val_str = str(v)
            val_str = val_str.replace("$timestamp", str(now_unix)).replace("$event_id", str(ctx_event_id))
            injected_headers[k] = val_str

    template = transform_config.get("template")
    if not template:
        return payload, injected_headers

    if isinstance(template, str):
        try:
            template = json.loads(template)
        except Exception:
            pass

    def _resolve_token(token: str) -> Any:
        clean = token.strip().strip("{}").strip()
        if clean.startswith("$"):
            clean = clean[1:]
        
        if clean.startswith("body.") or clean.startswith("payload."):
            prop = clean.split(".", 1)[1]
            return get_nested_value(payload, prop)
        elif clean.startswith("."):
            return get_nested_value(payload, clean[1:])
        elif clean.startswith("headers.") and headers:
            h_key = clean.split(".", 1)[1].lower()
            return next((v for hk, v in headers.items() if hk.lower() == h_key), None)
        elif clean in ("timestamp", "now", "date"):
            return now_iso
        elif clean in ("timestamp_unix", "unix_timestamp"):
            return now_unix
        elif clean in ("event_id", "id", "gateway_event_id"):
            return ctx_event_id or ""
        elif clean in ("event_type", "event"):
            return ctx_event_type or ""
        
        # Check if it directly maps to a top-level key in payload
        if isinstance(payload, dict) and clean in payload:
            return payload[clean]
        return None

    def _transform_value(val: Any) -> Any:
        if isinstance(val, dict):
            return {k: _transform_value(v) for k, v in val.items()}
        elif isinstance(val, list):
            return [_transform_value(item) for item in val]
        elif isinstance(val, str):
            s_val = val.strip()
            # 1. Exact single-token match (return actual type e.g. dict, int, str, or None)
            if (s_val.startswith("$") or s_val.startswith("{{") or s_val.startswith(".")) and not (" " in s_val):
                return _resolve_token(s_val)
            
            # 2. String interpolation for multiple tokens inside string
            pattern = re.compile(r'(\$(?:body\.[a-zA-Z0-9_\.]+|headers\.[a-zA-Z0-9_\-]+|event_id|event_type|timestamp)|\{\{[^}]+\}\})')
            if pattern.search(val):
                def _repl(match):
                    tok = match.group(1)
                    resolved = _resolve_token(tok)
                    return str(resolved) if resolved is not None else ""
                return pattern.sub(_repl, val)
            return val
        return val

    if isinstance(template, (dict, list)):
        transformed = _transform_value(template)
        return transformed, injected_headers

    return payload, injected_headers


def evaluate_filters(
    filters_config: Optional[Any],
    payload: Dict[str, Any],
    headers: Optional[Dict[str, Any]] = None,
    query_params: Optional[Dict[str, Any]] = None,
) -> Tuple[bool, str]:
    """
    Evaluates a collection of filter rules.
    filters_config can be:
      - None or empty list: returns (True, "No filters defined")
      - List of rules: evaluated with AND logic
      - Dict with {"rules": [...], "strategy": "and" | "or"}
      - Nested JSON schema dictionary with {body, headers, query, path}
    """
    if not filters_config:
        return True, "No filters defined"

    rules = []
    strategy = "and"

    if isinstance(filters_config, list):
        rules = filters_config
    elif isinstance(filters_config, dict):
        # Nested rule schemas with {body, headers, query, path}
        if "rules" not in filters_config and "strategy" not in filters_config:
            scopes = {key: value for key, value in filters_config.items() if key in {"body", "headers", "query", "path"}}
            if scopes:
                checks = []
                for scope, schema in scopes.items():
                    if scope == "body":
                        actual = payload
                    elif scope == "headers":
                        actual = {str(key).lower(): value for key, value in (headers or {}).items()}
                    elif scope == "query":
                        actual = query_params or {}
                    else:
                        actual = {"value": ""}
                    checks.append(_matches_rule_schema(actual, schema))
                return (all(checks), "Rule schema matched" if all(checks) else "Rule schema did not match")
            return (_matches_rule_schema(payload, filters_config), "Rule schema matched" if _matches_rule_schema(payload, filters_config) else "Rule schema did not match")
        rules = filters_config.get("rules", [])
        strategy = filters_config.get("strategy", "and").lower()

    # Filter out inactive or empty rules
    active_rules = [r for r in rules if isinstance(r, dict) and (r.get("property") or r.get("key"))]

    if not active_rules:
        return True, "No active filter rules defined"

    if not active_rules:
        return True, "No active filter rules defined"

    reasons = []

    if strategy == "or":
        for rule in active_rules:
            passed, reason = evaluate_single_rule(rule, payload, headers, query_params)
            if passed:
                return True, f"Filter matched rule on '{rule.get('property') or rule.get('key')}': {reason}"
            reasons.append(reason)
        return False, f"None of the OR filter conditions matched: {'; '.join(reasons)}"

    # Default: AND strategy
    for rule in active_rules:
        passed, reason = evaluate_single_rule(rule, payload, headers, query_params)
        if not passed:
            return False, f"Filter blocked: {reason}"

    return True, "All filter rules passed"


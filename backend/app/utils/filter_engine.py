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
    """
    if not filters_config:
        return True, "No filters defined"

    rules = []
    strategy = "and"

    if isinstance(filters_config, list):
        rules = filters_config
    elif isinstance(filters_config, dict):
        rules = filters_config.get("rules", [])
        strategy = filters_config.get("strategy", "and").lower()

    # Filter out inactive or empty rules
    active_rules = [r for r in rules if isinstance(r, dict) and r.get("property")]

    if not active_rules:
        return True, "No active filter rules defined"

    reasons = []

    if strategy == "or":
        for rule in active_rules:
            passed, reason = evaluate_single_rule(rule, payload, headers, query_params)
            if passed:
                return True, f"Filter matched rule on '{rule.get('property')}': {reason}"
            reasons.append(reason)
        return False, f"None of the OR filter conditions matched: {'; '.join(reasons)}"

    # Default: AND strategy
    for rule in active_rules:
        passed, reason = evaluate_single_rule(rule, payload, headers, query_params)
        if not passed:
            return False, f"Filter blocked: {reason}"

    return True, "All filter rules passed"

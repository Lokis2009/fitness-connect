import type { Template } from 'aws-cdk-lib/assertions';

/** Properties of a synthesised CloudFormation resource, as plain JSON. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type CfnProps = Record<string, any>;

/** Properties of every resource of `type` in the template. */
export function propsOf(template: Template, type: string): CfnProps[] {
  return Object.values(template.findResources(type)).map(
    (resource) => (resource['Properties'] ?? {}) as CfnProps,
  );
}
